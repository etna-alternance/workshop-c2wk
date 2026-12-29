import secrets
import sqlite3
import threading
from functools import wraps

from flask import Flask, g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__)

db = sqlite3.connect(":memory:", check_same_thread=False, isolation_level=None)
db.row_factory = sqlite3.Row
lock = threading.Lock()

db.executescript("""
CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password TEXT NOT NULL);
CREATE TABLE tokens (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL);
CREATE TABLE tasks (id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT DEFAULT '',
                    done INTEGER DEFAULT 0, owner_id INTEGER NOT NULL);
CREATE TABLE tags (task_id INTEGER NOT NULL, name TEXT NOT NULL, UNIQUE (task_id, name));
CREATE TABLE comments (id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL, author_id INTEGER NOT NULL,
                       content TEXT NOT NULL);
CREATE TABLE assignees (task_id INTEGER NOT NULL, user_id INTEGER NOT NULL, UNIQUE (task_id, user_id));
""")

# the accounts of the workshop, created again at each launch
for username in ("jean", "marc"):
    db.execute("INSERT INTO users (username, password) VALUES (?, ?)", (username, generate_password_hash("password")))


def query(sql, params=()):
    with lock:
        return [dict(row) for row in db.execute(sql, params).fetchall()]


def execute(sql, params=()):
    with lock:
        return db.execute(sql, params).lastrowid


def login_required(f):
    @wraps(f)
    def wrapper(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        token = header.removeprefix("Bearer ")
        rows = query("SELECT users.id, users.username FROM tokens JOIN users ON users.id = tokens.user_id "
                     "WHERE tokens.token = ?", (token,))
        if not rows:
            return jsonify({"error": "unauthorized"}), 401
        g.user = rows[0]
        return f(*args, **kwargs)
    return wrapper


def find_task(task_id):
    rows = query("SELECT * FROM tasks WHERE id = ? AND (owner_id = ? OR id IN "
                 "(SELECT task_id FROM assignees WHERE user_id = ?))", (task_id, g.user["id"], g.user["id"]))
    return rows[0] if rows else None


def full_task(task):
    task["done"] = bool(task["done"])
    task["tags"] = [r["name"] for r in query("SELECT name FROM tags WHERE task_id = ?", (task["id"],))]
    task["assignees"] = [r["username"] for r in query(
        "SELECT username FROM users JOIN assignees ON users.id = assignees.user_id WHERE task_id = ?",
        (task["id"],))]
    task["comments"] = query(
        "SELECT comments.id, username AS author, content FROM comments "
        "JOIN users ON users.id = comments.author_id WHERE task_id = ?", (task["id"],))
    return task


@app.post("/register")
def register():
    username = (request.json or {}).get("username")
    password = (request.json or {}).get("password")
    if not username or not password:
        return jsonify({"error": "username and password are required"}), 400
    if query("SELECT id FROM users WHERE username = ?", (username,)):
        return jsonify({"error": "username already taken"}), 409
    user_id = execute("INSERT INTO users (username, password) VALUES (?, ?)",
                      (username, generate_password_hash(password)))
    return jsonify({"id": user_id, "username": username}), 201


@app.post("/login")
def login():
    username = (request.json or {}).get("username")
    password = (request.json or {}).get("password")
    rows = query("SELECT * FROM users WHERE username = ?", (username,))
    if not rows or not check_password_hash(rows[0]["password"], password or ""):
        return jsonify({"error": "bad credentials"}), 401
    token = secrets.token_hex(16)
    execute("INSERT INTO tokens (token, user_id) VALUES (?, ?)", (token, rows[0]["id"]))
    return jsonify({"token": token})


@app.get("/users")
@login_required
def list_users():
    return jsonify(query("SELECT id, username FROM users"))


@app.get("/tasks")
@login_required
def list_tasks():
    tasks = query("SELECT * FROM tasks WHERE owner_id = ? OR id IN "
                  "(SELECT task_id FROM assignees WHERE user_id = ?)", (g.user["id"], g.user["id"]))
    return jsonify([full_task(t) for t in tasks])


@app.post("/tasks")
@login_required
def create_task():
    title = (request.json or {}).get("title")
    description = (request.json or {}).get("description", "")
    if not title:
        return jsonify({"error": "title is required"}), 400
    task_id = execute("INSERT INTO tasks (title, description, owner_id) VALUES (?, ?, ?)",
                      (title, description, g.user["id"]))
    return jsonify(full_task(find_task(task_id))), 201


@app.get("/tasks/<int:task_id>")
@login_required
def get_task(task_id):
    task = find_task(task_id)
    if not task:
        return jsonify({"error": "task not found"}), 404
    return jsonify(full_task(task))


@app.put("/tasks/<int:task_id>")
@login_required
def update_task(task_id):
    task = find_task(task_id)
    if not task:
        return jsonify({"error": "task not found"}), 404
    body = request.json or {}
    execute("UPDATE tasks SET title = ?, description = ?, done = ? WHERE id = ?",
            (body.get("title", task["title"]), body.get("description", task["description"]),
             int(body.get("done", task["done"])), task_id))
    return jsonify(full_task(find_task(task_id)))


@app.delete("/tasks/<int:task_id>")
@login_required
def delete_task(task_id):
    task = find_task(task_id)
    if not task:
        return jsonify({"error": "task not found"}), 404
    if task["owner_id"] != g.user["id"]:
        return jsonify({"error": "only the owner can delete a task"}), 403
    execute("DELETE FROM tags WHERE task_id = ?", (task_id,))
    execute("DELETE FROM comments WHERE task_id = ?", (task_id,))
    execute("DELETE FROM assignees WHERE task_id = ?", (task_id,))
    execute("DELETE FROM tasks WHERE id = ?", (task_id,))
    return "", 204


@app.post("/tasks/<int:task_id>/tags")
@login_required
def add_tag(task_id):
    if not find_task(task_id):
        return jsonify({"error": "task not found"}), 404
    name = (request.json or {}).get("name")
    if not name:
        return jsonify({"error": "name is required"}), 400
    execute("INSERT OR IGNORE INTO tags (task_id, name) VALUES (?, ?)", (task_id, name))
    return jsonify(full_task(find_task(task_id))), 201


@app.delete("/tasks/<int:task_id>/tags/<name>")
@login_required
def remove_tag(task_id, name):
    if not find_task(task_id):
        return jsonify({"error": "task not found"}), 404
    execute("DELETE FROM tags WHERE task_id = ? AND name = ?", (task_id, name))
    return "", 204


@app.post("/tasks/<int:task_id>/comments")
@login_required
def add_comment(task_id):
    if not find_task(task_id):
        return jsonify({"error": "task not found"}), 404
    content = (request.json or {}).get("content")
    if not content:
        return jsonify({"error": "content is required"}), 400
    execute("INSERT INTO comments (task_id, author_id, content) VALUES (?, ?, ?)",
            (task_id, g.user["id"], content))
    return jsonify(full_task(find_task(task_id))), 201


@app.post("/tasks/<int:task_id>/assignees")
@login_required
def assign_user(task_id):
    if not find_task(task_id):
        return jsonify({"error": "task not found"}), 404
    users = query("SELECT id FROM users WHERE username = ?", ((request.json or {}).get("username"),))
    if not users:
        return jsonify({"error": "user not found"}), 404
    execute("INSERT OR IGNORE INTO assignees (task_id, user_id) VALUES (?, ?)", (task_id, users[0]["id"]))
    return jsonify(full_task(find_task(task_id))), 201
