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
