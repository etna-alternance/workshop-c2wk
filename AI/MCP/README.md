# Cheat sheet for MCP

## MCP

### Preamble

The Model Context Protocol (MCP) is an open protocol that lets an AI
application (Claude, an IDE, an agent) use external tools and data through one
standard interface, instead of one custom integration per tool and per AI.

It is built on [JSON-RPC](https://www.jsonrpc.org/) 2.0: the host (the AI
application) runs one client per server, and the server exposes tools,
resources and prompts. The messages travel over `stdio` (the host launches the
server and talks into its stdin/stdout) or over Streamable HTTP (the server is
reachable at a URL).

In this workshop we play the engineer who receives a todo list API written in
`Flask` by a previous team, with no documentation at all. We will discover it,
then write an MCP server with the official Python SDK that exposes it as `11`
tools an AI agent can use, test it by hand and with the MCP Inspector, and at
the end plug it into a real agent.

### Workshop

The API is given into the `api` folder, here is what the previous team left us:

```tree
.
└── api
    ├── app.py            # the whole API, one file
    └── requirements.txt  # flask, nothing else
```

#### Discover the legacy API

The first thing to do with a Flask project you don't know is to ask Flask
itself what it exposes, with its [`routes` command](https://flask.palletsprojects.com/en/stable/cli/):

```shell
cd api
uv run --with-requirements requirements.txt flask --app app routes
```

```txt
Endpoint     Methods  Rule                            
-----------  -------  --------------------------------
add_comment  POST     /tasks/<int:task_id>/comments   
add_tag      POST     /tasks/<int:task_id>/tags       
assign_user  POST     /tasks/<int:task_id>/assignees  
create_task  POST     /tasks                          
delete_task  DELETE   /tasks/<int:task_id>            
get_task     GET      /tasks/<int:task_id>            
list_tasks   GET      /tasks                          
list_users   GET      /users                          
login        POST     /login                          
register     POST     /register                       
remove_tag   DELETE   /tasks/<int:task_id>/tags/<name>
static       GET      /static/<path:filename>         
update_task  PUT      /tasks/<int:task_id>            
```

`uv run --with-requirements requirements.txt` installs what is into the
`requirements.txt` into a throwaway environment and runs the command inside, so
there is no virtual environment to create or to activate.

We already have the whole map: an account (`register`, `login`), tasks
(`list`, `create`, `get`, `update`, `delete`), and on a task some tags, some
comments and some assignees. The `static` route is added by Flask itself, we
can forget it.

Now we need to know how to send them, so let's open `app.py`. We will not
overexplain Flask, it's not the subject, tho two parts are interesting for us,
the first one is at the top of the file:

```python
db = sqlite3.connect(":memory:", check_same_thread=False, isolation_level=None)
```

The database lives into the memory, so keep in mind that every time you stop
the API, the accounts and the tasks are gone.

The second one is the function that protects the routes:

```python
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
```

So every route with `@login_required` above it wants an
`Authorization: Bearer <token>` header, and the token is the one given by
`/login`. The bodies are read with `request.json`, so we send JSON, and the
errors always look like `{"error": "..."}`.

Let's launch it:

```shell
uv run --with-requirements requirements.txt flask --app app run
```

```txt
 * Serving Flask app 'app'
 * Debug mode: off
WARNING: This is a development server. Do not use it in a production deployment. Use a production WSGI server instead.
 * Running on http://127.0.0.1:5000
Press CTRL+C to quit
```

>[!WARNING]
>On macOS the port `5000` is often already taken by the AirPlay receiver. Add
>`--port 5001` to the command, use `5001` into the `curl`, and give
>`TODO_API_URL=http://localhost:5001` to the MCP server later, like the
>account.

Leave it running and from another terminal let's call it by hand like a
client would. First 2 accounts, `jean` and `marc`:

```shell
curl -X POST http://localhost:5000/register -H "Content-Type: application/json" -d '{"username": "jean", "password": "password"}'
curl -X POST http://localhost:5000/register -H "Content-Type: application/json" -d '{"username": "marc", "password": "password"}'
```

```txt
{"id":1,"username":"jean"}
{"id":2,"username":"marc"}
```

Then let's log in as `jean`:

```shell
curl -X POST http://localhost:5000/login -H "Content-Type: application/json" -d '{"username": "jean", "password": "password"}'
```

```txt
{"token":"6824a27e8d7b77b7c81e4537abde636a"}
```

Put your token (yours is different) into a variable to stop copying it:

```shell
TOKEN=6824a27e8d7b77b7c81e4537abde636a
```

Without the header the API says no, with it we have our (empty) list:

```shell
curl http://localhost:5000/tasks
curl http://localhost:5000/tasks -H "Authorization: Bearer $TOKEN"
```

```txt
{"error":"unauthorized"}
[]
```

Now let's create a task, put a tag on it, write a comment and put `marc` in it:

```shell
curl -X POST http://localhost:5000/tasks -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"title": "Fix the login page"}'
curl -X POST http://localhost:5000/tasks/1/tags -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"name": "urgent"}'
curl -X POST http://localhost:5000/tasks/1/comments -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"content": "on it"}'
curl -X POST http://localhost:5000/tasks/1/assignees -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"username": "marc"}'
```

```txt
{"assignees":[],"comments":[],"description":"","done":false,"id":1,"owner_id":1,"tags":[],"title":"Fix the login page"}
{"assignees":[],"comments":[],"description":"","done":false,"id":1,"owner_id":1,"tags":["urgent"],"title":"Fix the login page"}
{"assignees":[],"comments":[{"author":"jean","content":"on it","id":1}],"description":"","done":false,"id":1,"owner_id":1,"tags":["urgent"],"title":"Fix the login page"}
{"assignees":["marc"],"comments":[{"author":"jean","content":"on it","id":1}],"description":"","done":false,"id":1,"owner_id":1,"tags":["urgent"],"title":"Fix the login page"}
```

Each route answers with the whole task, pretty handy. And if we try to assign
someone who doesn't exist:

```shell
curl -X POST http://localhost:5000/tasks/1/assignees -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"username": "ghost"}'
```

```txt
{"error":"user not found"}
```

With this in mind we know everything we need: which routes, which bodies, how
the auth works and what an error looks like. Keep the API running for the rest
of the workshop.

#### Initialize the MCP server

Still into the second terminal, at the top of the project (next to `api`), let's create
our Python project with [uv](https://docs.astral.sh/uv/):

```shell
uv init --no-package todo-mcp
cd todo-mcp
```

```tree
todo-mcp
├── .python-version  # the Python version of the project
├── README.md
├── main.py          # a "Hello from todo-mcp!"
└── pyproject.toml   # the project and its dependencies
```

(you also get a `.git` and a `.gitignore` if you are not already into a git
repository). The `--no-package` is because we are writing a program, not a
library: without it uv creates a `src` folder to build a package, we don't need
it.

Now let's look into the [README of the Python SDK](https://github.com/modelcontextprotocol/python-sdk)
and let's find how to install it, under "Installation" you can see:

>```bash
>uv add "mcp[cli]"      # or: pip install "mcp[cli]"
>```
>
>The `cli` extra adds the `mcp` command-line tool (`mcp dev`, `mcp run`, `mcp install`) on top of the SDK
>
>https://github.com/modelcontextprotocol/python-sdk#installation

We also need something to call our API, so let's add
[httpx](https://www.python-httpx.org/) with it:

```shell
uv add "mcp[cli]" httpx
```

The `pyproject.toml` now has our 2 dependencies, and a `uv.lock` appeared with
the exact version of everything. We will put our server into a `server.py`, so
you can remove `main.py`:

```shell
rm main.py
```

#### A first tool

Right below, the README gives us a whole server:

>```python
>from mcp.server import MCPServer
>
>mcp = MCPServer("Demo")
>
>
>@mcp.tool()
>def add(a: int, b: int) -> int:
>    """Add two numbers."""
>    return a + b
>```
>
>https://github.com/modelcontextprotocol/python-sdk#a-server-in-15-lines

A tool is a plain Python function with `@mcp.tool()` above it. Let's write our
first one, `register`, which doesn't need a token, into a `server.py`:

```python
# server.py
import os

import httpx
from mcp.server import MCPServer

API_URL = os.environ.get("TODO_API_URL", "http://localhost:5000")

mcp = MCPServer("Todo")


@mcp.tool()
def register(username: str, password: str) -> dict:
    """Create a new account."""
    response = httpx.post(API_URL + "/register", json={"username": username, "password": password})
    return response.json()


if __name__ == "__main__":
    mcp.run()
```

We've defined here a server named `Todo` with one tool. The SDK reads
everything from the function: the name of the tool is the name of the function,
the description is the docstring, and the arguments come from the type hints.
`mcp.run()` without argument starts the server on `stdio`. Let's launch it:

```shell
uv run server.py
```

Nothing happens, and it doesn't give you the hand back. Don't panic, it's
normal:

>Nothing prints, and it doesn't return. That silence is correct: a stdio server
>is waiting for a host to speak first on stdin
>
>https://py.sdk.modelcontextprotocol.io/get-started/real-host/#it-doesnt-show-up

#### Talk to it by hand

Our server is reading its stdin, and our keyboard is its stdin, so let's be the
host ourselves. A message is one JSON per line, tho what do we have to send ?
let's scrap the [spec](https://modelcontextprotocol.io/specification/2026-07-28/basic):

>Client requests carry the following `io.modelcontextprotocol/*` fields in
>`_meta`; fields marked as required **MUST** be included on every request.
>
>```json
>{
>  "jsonrpc": "2.0",
>  "id": 2,
>  "method": "tools/call",
>  "params": {
>    "name": "get_weather",
>    "arguments": {
>      "location": "New York"
>    },
>    "_meta": {
>      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
>      "io.modelcontextprotocol/clientInfo": {
>        "name": "ExampleClient",
>        "version": "1.0.0"
>      },
>      "io.modelcontextprotocol/clientCapabilities": {},
>      "traceparent": "00-0af7651916cd43dd8448eb211c80319c-00f067aa0ba902b7-01"
>    }
>  }
>}
>```
>
>https://modelcontextprotocol.io/specification/2026-07-28/basic#_meta

So every request says by itself which version of the protocol it speaks
(`2026-07-28`, the current one) and what the client is able to do (here
nothing, `{}`). The `clientInfo` and the `traceparent` are optional, we skip
them. Paste this line into the terminal of the server and press enter:

```json
{"jsonrpc": "2.0", "id": 1, "method": "server/discover", "params": {"_meta": {"io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}}}}
```

```json
{"jsonrpc":"2.0","id":1,"result":{"cacheScope":"private","capabilities":{"prompts":{"listChanged":true},"resources":{"listChanged":true,"subscribe":true},"tools":{"listChanged":true}},"resultType":"complete","supportedVersions":["2026-07-28"],"ttlMs":0,"_meta":{"io.modelcontextprotocol/serverInfo":{"name":"Todo","version":""}}}}
```

`server/discover` is the "who are you ?" of MCP: our server answers with its
name, the versions it speaks and its capabilities (it has `tools`). The `id` is
JSON-RPC, the answer has the same `id` as the request so the client knows which
question it answers. Now let's ask for the tools:

```json
{"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {"_meta": {"io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}}}}
```

```json
{"jsonrpc":"2.0","id":2,"result":{"cacheScope":"private","resultType":"complete","tools":[{"description":"Create a new account.","inputSchema":{"type":"object","properties":{"username":{"title":"Username","type":"string"},"password":{"title":"Password","type":"string"}},"required":["username","password"],"title":"registerArguments"},"name":"register"}],"ttlMs":0,"_meta":{"io.modelcontextprotocol/serverInfo":{"name":"Todo","version":""}}}}
```

The interesting part is here: our docstring became the `description`, and our
type hints became a JSON Schema into `inputSchema` (2 strings, both required).
This is exactly what the AI receives, and the only thing it knows about our
tool. Now let's call it:

```json
{"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "register", "arguments": {"username": "paul", "password": "password"}, "_meta": {"io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}}}}
```

```json
{"jsonrpc":"2.0","id":3,"result":{"content":[{"text":"{\n  \"id\": 3,\n  \"username\": \"paul\"\n}","type":"text"}],"isError":false,"resultType":"complete","_meta":{"io.modelcontextprotocol/serverInfo":{"name":"Todo","version":""}}}}
```

`paul` is created into our API ! The answer of the tool is into `content`, as a
text, because it's what a model reads. You also see a line like
`INFO HTTP Request: POST http://localhost:5000/register "HTTP/1.1 201 CREATED"`
going by, it's the log of `httpx` written on stderr: only stdout is the
protocol.

Send exactly the same `tools/call` line a second time:

```json
{"jsonrpc":"2.0","id":3,"result":{"content":[{"text":"{\n  \"error\": \"username already taken\"\n}","type":"text"}],"isError":false,"resultType":"complete","_meta":{"io.modelcontextprotocol/serverInfo":{"name":"Todo","version":""}}}}
```

The API said no, tho look at `"isError":false`: for the client the tool worked,
and `{"error": "username already taken"}` is just its answer. Keep this in
mind, we will fix it right after.

Stop the server with `CTRL+D`, it closes its stdin (`CTRL+C` doesn't stop it
while it's waiting for a line).

>[!NOTE]
>Before the `2026-07-28` version, a connection started with a handshake: an
>`initialize` request, then a `notifications/initialized` notification, and
>only then the real requests. You will still see it into a lot of tutorials and
>clients (the Inspector below uses it), and the SDK answers both.
>
>See more here: https://py.sdk.modelcontextprotocol.io/protocol-versions/

#### Errors for the model

Let's look into the [SDK documentation about errors](https://py.sdk.modelcontextprotocol.io/servers/handling-errors/):

>Never `return` an error message from a tool. A returned string has
>`is_error=False`, so to the model (and to every client UI) it looks like the
>tool worked and that string was the answer. `raise`. The flag is the signal.
>
>https://py.sdk.modelcontextprotocol.io/servers/handling-errors/#an-error-the-model-can-fix

So we raise a `ToolError` when the API answers with an error. All our tools
will call the API the same way, so let's put it into one `call` function:

```python
# server.py
import os

import httpx
from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

API_URL = os.environ.get("TODO_API_URL", "http://localhost:5000")

mcp = MCPServer("Todo")


def call(method: str, path: str, body: dict | None = None, token: str | None = None):
    """Send a request to the todo API, a 4xx or 5xx becomes a tool error."""
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    response = httpx.request(method, API_URL + path, json=body, headers=headers)
    if response.is_error:
        raise ToolError(f"{response.status_code} {response.json()['error']}")
    return response.json() if response.content else None


@mcp.tool()
def register(username: str, password: str) -> dict:
    """Create a new account."""
    return call("POST", "/register", {"username": username, "password": password})


if __name__ == "__main__":
    mcp.run()
```

`call` sends the request with the token when there is one, and if the status
is an error (`response.is_error`, so `4xx` or `5xx`) it raises a `ToolError`
with the code and the message of the API. Some routes answer `204` with no
body, that's why the last line returns `None` for them.

Relaunch the server (`uv run server.py`) and paste the same `tools/call` line:

```json
{"jsonrpc":"2.0","id":3,"result":{"content":[{"text":"Error executing tool register: 409 username already taken","type":"text"}],"isError":true,"resultType":"complete","_meta":{"io.modelcontextprotocol/serverInfo":{"name":"Todo","version":""}}}}
```

`"isError":true`, and the message tells the model what happened, so it can
try another username instead of believing that it worked. Stop it with
`CTRL+D`.

#### Log in from the environment

All the other routes need a token, so who logs in ? the model, with a `login`
tool, and we keep the token into the server ? let's scrap the
[spec](https://modelcontextprotocol.io/specification/2026-07-28/basic) again:

>Servers **MUST NOT** rely on prior requests over the same connection to
>establish context (e.g., capabilities, protocol version, client identity).
>
>https://modelcontextprotocol.io/specification/2026-07-28/basic#statelessness

>implementations using STDIO transport **SHOULD NOT** follow this specification,
>and instead retrieve credentials from the environment.
>
>https://modelcontextprotocol.io/specification/2026-07-28/basic#auth

Pretty clear: no state between 2 calls, and the credentials come from the
environment. So the account is given in `TODO_USERNAME` and `TODO_PASSWORD`,
and each tool logs in before calling the API. It's one more request each time,
tho it's a local API, it takes a few milliseconds, and the model never sees a
password or a token.

Let's add this function under `call`:

```python
def call_as_user(method: str, path: str, body: dict | None = None):
    """Same as call, logged in with the account of the environment."""
    credentials = {"username": os.environ.get("TODO_USERNAME"), "password": os.environ.get("TODO_PASSWORD")}
    token = call("POST", "/login", credentials)["token"]
    return call(method, path, body, token)
```

#### All the tools

Now we can write one tool per route. Here is the whole `server.py`:

```python
# server.py
import os

import httpx
from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

API_URL = os.environ.get("TODO_API_URL", "http://localhost:5000")

mcp = MCPServer("Todo")


def call(method: str, path: str, body: dict | None = None, token: str | None = None):
    """Send a request to the todo API, a 4xx or 5xx becomes a tool error."""
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    response = httpx.request(method, API_URL + path, json=body, headers=headers)
    if response.is_error:
        raise ToolError(f"{response.status_code} {response.json()['error']}")
    return response.json() if response.content else None


def call_as_user(method: str, path: str, body: dict | None = None):
    """Same as call, logged in with the account of the environment."""
    credentials = {"username": os.environ.get("TODO_USERNAME"), "password": os.environ.get("TODO_PASSWORD")}
    token = call("POST", "/login", credentials)["token"]
    return call(method, path, body, token)


@mcp.tool()
def register(username: str, password: str) -> dict:
    """Create a new account."""
    return call("POST", "/register", {"username": username, "password": password})


@mcp.tool()
def list_users() -> list[dict]:
    """List all the users."""
    return call_as_user("GET", "/users")


@mcp.tool()
def list_tasks() -> list[dict]:
    """List the tasks created by the current user or assigned to them."""
    return call_as_user("GET", "/tasks")


@mcp.tool()
def get_task(task_id: int) -> dict:
    """Get a task with its tags, comments and assignees."""
    return call_as_user("GET", f"/tasks/{task_id}")


@mcp.tool()
def create_task(title: str, description: str = "") -> dict:
    """Create a task and return it with its id."""
    return call_as_user("POST", "/tasks", {"title": title, "description": description})


@mcp.tool()
def update_task(task_id: int, title: str | None = None, description: str | None = None,
                done: bool | None = None) -> dict:
    """Change only the given fields of a task."""
    body = {"title": title, "description": description, "done": done}
    return call_as_user("PUT", f"/tasks/{task_id}", {key: value for key, value in body.items() if value is not None})


@mcp.tool()
def delete_task(task_id: int) -> str:
    """Delete a task, only its owner can do it."""
    call_as_user("DELETE", f"/tasks/{task_id}")
    return f"task {task_id} deleted"


@mcp.tool()
def add_tag(task_id: int, name: str) -> dict:
    """Add a tag to a task."""
    return call_as_user("POST", f"/tasks/{task_id}/tags", {"name": name})


@mcp.tool()
def remove_tag(task_id: int, name: str) -> str:
    """Remove a tag from a task."""
    call_as_user("DELETE", f"/tasks/{task_id}/tags/{name}")
    return f"tag {name} removed from task {task_id}"


@mcp.tool()
def add_comment(task_id: int, content: str) -> dict:
    """Add a comment to a task."""
    return call_as_user("POST", f"/tasks/{task_id}/comments", {"content": content})


@mcp.tool()
def assign_user(task_id: int, username: str) -> dict:
    """Assign a user to a task, the user must have an account (see list_users)."""
    return call_as_user("POST", f"/tasks/{task_id}/assignees", {"username": username})


if __name__ == "__main__":
    mcp.run()
```

It's a long file but every tool follows the same pattern: the route, the body
built from the arguments, and the answer of the API given back as it is.

The docstrings are not for us, they are for the model, it's the only thing
that tells it when to use a tool. That's why they say what the tool really does
on the API ("only its owner can do it", "the user must have an account (see
list_users)"): the model can avoid a mistake instead of making it and reading
the error. A default value makes an argument optional, so `update_task` can
change only the `done` of a task.

>[!NOTE]
>A tool is one of the 3 things a server can expose: the tools are called by the
>model, the resources are data that the application gives to the model, and the
>prompts are templates that the user picks. An API that does things is all
>tools.
>
>See more here: https://py.sdk.modelcontextprotocol.io/get-started/first-steps/

#### Test it with the Inspector

Pasting JSON by hand once is enough, let's use the tool made for it, the
[MCP Inspector](https://github.com/modelcontextprotocol/inspector). Our server
needs the account of `jean`, and the
[Inspector documentation](https://github.com/modelcontextprotocol/inspector/blob/main/docs/mcp-server-configuration.md)
has the option for it:

>`-e <KEY=VALUE>`: Environment variable for a stdio server; repeatable
>
>https://github.com/modelcontextprotocol/inspector/blob/main/docs/mcp-server-configuration.md#the-shared-flags

```shell
npx @modelcontextprotocol/inspector -e TODO_USERNAME=jean -e TODO_PASSWORD=password uv run server.py
```

>[!WARNING]
>The SDK has a shortcut, `uv run mcp dev server.py`, tho it doesn't give our
>account to the server, even if you `export` it into your terminal, and every
>tool that logs in answers `401 bad credentials`.

It opens the page into your browser (otherwise open the link that it prints).
Click on the switch of our server, it says `Connected`, and on the right the
`Messages` show the `INITIALIZE` and `NOTIFICATIONS/INITIALIZED` of the old
handshake, then the `TOOLS/LIST`.

>[!WARNING]
>The Inspector needs Node.js `22.23.4` or newer on the `22` line (or `24.22.1`,
>`26.12.1`). With an older one `npx` prints an `EBADENGINE` warning, it still
>worked here with `22.22.1`.

Go into the `Tools` tab at the top, our `11` tools are listed. Click on
`list_users`, then `Execute Tool`, the `Results` show our accounts:

```json
{
  "id": 1,
  "username": "jean"
}
{
  "id": 2,
  "username": "marc"
}
{
  "id": 3,
  "username": "paul"
}
```

Now click on `assign_user`, the Inspector built a form from our type hints
with a `Task Id *` and a `Username *` field. Put `1` and `ghost`, then
`Execute Tool`:

```txt
Tool Error
Error executing tool assign_user: 404 user not found
```

It's exactly the `{"error":"user not found"}` that we had with `curl`, but this
time for the model. You can play with every tool, the `History` keeps your
runs, and the `Messages` on the right show each `TOOLS/CALL`.

#### Plug it into an AI agent

>[!NOTE]
>This part is the only one that needs an AI subscription (Claude, Cursor,
>Copilot...), everything before works without.

A host launches our server itself, so the only thing it needs is the command
that starts it. The SDK documentation explains why with absolute paths:

>The host launches your server from *its* working directory, not the one you
>registered from. `server.py` where `/absolute/path/to/server.py` is needed is
>the single most common failure.
>
>https://py.sdk.modelcontextprotocol.io/get-started/real-host/#it-doesnt-show-up

Our server has its own dependencies (`httpx`), so we let uv run it from its
folder with `--directory`. You can check the command before giving it to
anyone (replace the path by yours, `pwd` into `todo-mcp` gives it):

```shell
uv --directory /absolute/path/to/todo-mcp run server.py
```

If it waits silently, it's good (`CTRL+D` to stop it). Then most hosts read
the same JSON shape, from the [same page](https://py.sdk.modelcontextprotocol.io/get-started/real-host/):
a `mcpServers` object, one entry per server with its `command` and its `args`.
Claude Desktop reads it into `claude_desktop_config.json`, Cursor into
`.cursor/mcp.json`, Claude Code into `.mcp.json`. With our server and our
account it gives:

```json
{
  "mcpServers": {
    "todo": {
      "command": "uv",
      "args": ["--directory", "/absolute/path/to/todo-mcp", "run", "server.py"],
      "env": {
        "TODO_USERNAME": "jean",
        "TODO_PASSWORD": "password"
      }
    }
  }
}
```

`env` is what the Inspector `-e` did: the environment given to our server, so
here is our account. VS Code is the only one that differs, its
`.vscode/mcp.json` uses `servers` instead of `mcpServers` and wants a type on
each entry:

>```json
>{
>  "servers": {
>    "bookshop": {
>      "type": "stdio",
>      "command": "uv",
>      "args": ["run", "--with", "mcp[cli]", "mcp", "run", "/absolute/path/to/server.py"]
>    }
>  }
>}
>```
>
>https://py.sdk.modelcontextprotocol.io/get-started/real-host/#vs-code

Those files hold a password, so **NEVER** commit one with a real account into
it, `jean` / `password` is only for the workshop.

For Claude Code there is also a command, from its
[documentation](https://code.claude.com/docs/en/mcp):

>```bash
># Basic syntax
>claude mcp add [options] <name> -- <command> [args...]
>```
>
>* `project`: shared with everyone in the project via the `.mcp.json` file
>
>https://code.claude.com/docs/en/mcp

```shell
claude mcp add --transport stdio --env TODO_USERNAME=jean --env TODO_PASSWORD=password --scope project todo -- uv --directory /absolute/path/to/todo-mcp run server.py
```

With `--scope project` the entry goes into the `.mcp.json` of the project,
it's the same shape as above, so let's write it ourselves at the top of the
project, next to `api` and `todo-mcp`:

```json
{
  "mcpServers": {
    "todo": {
      "command": "uv",
      "args": ["--directory", "todo-mcp", "run", "server.py"],
      "env": {
        "TODO_USERNAME": "jean",
        "TODO_PASSWORD": "password"
      }
    }
  }
}
```

Here a relative path works, because Claude Code starts the server from the
folder where you launch it, so launch it from the top of the project. Claude
Code names the tools `mcp__<server>__<tool>`, so ours are
`mcp__todo__create_task`, `mcp__todo__assign_user`... and `mcp__todo` alone
means all the tools of the server, we use it with `--allowedTools` so the
agent doesn't ask before each call.

On my side, with the prompt below, the agent called `register`,
`create_task`, `add_tag`, `add_comment`, `assign_user` then `get_task`, and
when I asked it to assign someone without an account, it called `list_users`
first and answered that this person has no account, thanks to our
descriptions.

`--mcp-config .mcp.json --strict-mcp-config` loads only the servers of our
file. Go back to the top of the project (`cd ..`), check that the API is still
running, and just launch it !

```shell
claude -p "Create an account for lucie (password: password), then create a task 'Fix the signup page' tagged urgent, comment 'the button does nothing on Firefox' on it, and assign lucie to it. Then show me the task." --mcp-config .mcp.json --strict-mcp-config --allowedTools "mcp__todo"
```
