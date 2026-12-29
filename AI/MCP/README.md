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

Why it exists: without it, to let an AI use your tool you write glue code for
each AI application (one way to describe the functions for this one, another
for that one), and again for each new tool, so `3` AI applications and `10`
tools make `30` integrations. With MCP a tool is described once, as a server,
and every host that speaks MCP can use it. The price is one more program to
write and to run, and an AI that acts with the rights of the account that you
give to the server: what it can do is only what you expose, so you expose with
care. And if you have only one AI application and 2 functions, giving them
directly to the model is enough.

In this workshop we play the engineer who receives a todo list API written in
`Flask` by a previous team, with no documentation at all. We will discover it,
then write an MCP server with the official Python SDK that exposes it as `11`
tools an AI agent can use, test it with the MCP Inspector, and at
the end plug it into a real agent.

### Workshop

You need [uv](https://docs.astral.sh/uv/getting-started/installation/) and
[Node.js](https://nodejs.org/) (for the `npx` of the Inspector) installed.
The API is given: into an empty folder, copy the `api` folder that is into the
`cheat_project` of this workshop (only this one, the rest is the solution). Here
is what the previous team left us:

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
overexplain Flask, it's not the subject, but two parts are interesting for us,
the first one is at the top of the file:

```python
db = sqlite3.connect(":memory:", check_same_thread=False, isolation_level=None)
```

The database lives into the memory, so keep in mind that every time you stop
the API, the accounts and the tasks are gone.

The second one is the `login_required` function, so every route with
`@login_required` above it wants an `Authorization: Bearer <token>` header,
and the token is the one given by `/login`. The bodies are read with
`request.json`, so we send JSON, and the errors always look like
`{"error": "..."}`.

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
>`--port 5001` to the command, use `5001` into the `curl`, and later add
>`-e TODO_API_URL=http://localhost:5001` to the Inspector command (or a
>`TODO_API_URL` line into the `env` of `.mcp.json`).

The database is into the memory, and the API creates 2 accounts at each launch,
`jean` and `marc`, both with `password` as password. Leave it running and from
another terminal let's call it by hand like a client would, first the login:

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

Now let's create a task, put a tag on it and put `marc` in it:

```shell
curl -X POST http://localhost:5000/tasks -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"title": "Fix the login page"}'
curl -X POST http://localhost:5000/tasks/1/tags -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"name": "urgent"}'
curl -X POST http://localhost:5000/tasks/1/assignees -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"username": "marc"}'
```

```txt
{"assignees":[],"comments":[],"description":"","done":false,"id":1,"owner_id":1,"tags":[],"title":"Fix the login page"}
{"assignees":[],"comments":[],"description":"","done":false,"id":1,"owner_id":1,"tags":["urgent"],"title":"Fix the login page"}
{"assignees":["marc"],"comments":[],"description":"","done":false,"id":1,"owner_id":1,"tags":["urgent"],"title":"Fix the login page"}
```

Each route answers with the whole task, pretty handy. With this in mind we
know everything we need: which routes, which bodies, how the auth works and
what an error looks like. Keep the API running for the rest of the workshop.

#### Initialize the MCP server

Still into the second terminal, at the top of the project (next to `api`),
let's create our Python project with [uv](https://docs.astral.sh/uv/) and
install everything we need, in one go:

```shell
uv init --no-package todo-mcp
cd todo-mcp
uv add "mcp[cli]" httpx
rm main.py
```

```tree
todo-mcp
├── .python-version  # the Python version of the project
├── README.md
├── pyproject.toml   # the project and its dependencies
└── uv.lock          # the exact version of everything
```

(you also get a `.venv` with the packages, and a `.git` and a `.gitignore` if
you are not already into a git repository). Line by line:

- `uv init --no-package todo-mcp` creates the project, the `--no-package` is
  because we are writing a program, not a library: without it uv creates a
  `src` folder to build a package, we don't need it.
- `uv add "mcp[cli]" httpx` installs the
  [Python SDK of MCP](https://github.com/modelcontextprotocol/python-sdk#installation)
  (its `cli` extra adds the `mcp` command-line tool) and
  [httpx](https://www.python-httpx.org/), to call our API.
- `rm main.py` removes the "Hello" file made by `uv init`, we will put our
  server into a `server.py`.

#### A first tool

Right below its installation part, the README of the SDK gives us a whole server:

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
first one, `register`, which doesn't need a token, into a `server.py`. All our
tools will call the API the same way, so we put it into one `call` function:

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

We've defined here a server named `Todo` with one tool. The SDK reads
everything from the function: the name of the tool is the name of the function,
the description is the docstring, and the arguments come from the type hints.
`mcp.run()` without argument starts the server on `stdio`.

`call` sends the request with the token when there is one, and if the status
is an error (`response.is_error`, so `4xx` or `5xx`) it raises a `ToolError`
with the code and the message of the API. Some routes answer `204` with no
body, that's why the last line returns `None` for them.

>[!WARNING]
>Don't `return` the error of the API as a text from a tool, the
>[SDK documentation](https://py.sdk.modelcontextprotocol.io/servers/handling-errors/#an-error-the-model-can-fix)
>says why: "A returned string has `is_error=False`, so to the model (and to
>every client UI) it looks like the tool worked and that string was the
>answer. `raise`." That's what our `ToolError` does.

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

Pretty clear: the server can't remember who logged in on the previous call, and
the credentials come from the environment. So the account is given in
`TODO_USERNAME` and `TODO_PASSWORD`, and each tool logs in before calling the
API. It's one more request each time, tho it's a local API, it takes a few
milliseconds, and the model never sees a password or a token.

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

Our server is not a program that we run and read, it waits for a host to talk
to it, so let's use the tool made for it, the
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

It opens the page into your browser (otherwise open the link that it prints, the
whole link, with the `MCP_INSPECTOR_API_TOKEN=...` it ends with). Click on the
switch of our server (the card is named `uv`), it says `Connected`, and on the
right the `Messages` show a `NOTIFICATIONS/INITIALIZED` (the client and the
server said hello, they agree on the version of the protocol), then a few
listing requests such as `TOOLS/LIST`. Stop the Inspector with CTRL+C when you
are done, and keep in mind that a second one can't start while the first still
holds its ports.

>[!NOTE]
>In the backstage, the Inspector launches `uv run server.py` itself and talks
>into its stdin, one JSON-RPC message per line, and the server answers on its
>stdout (the server also logs on stderr, only stdout is the protocol). The
>Inspector still speaks the previous version of the protocol (`2025-11-25`), it
>starts with an `initialize` request and a `notifications/initialized`, the
>version `2026-07-28` removed those two. Then the request for the list of the
>tools is this line:
>
>```json
>{"method":"tools/list","jsonrpc":"2.0","id":2,"params":{"_meta":{"progressToken":2}}}
>```
>
>That's why a server started alone prints nothing and doesn't return: it's
>waiting for a host to speak first.
>
>See more here: https://py.sdk.modelcontextprotocol.io/get-started/real-host/#it-doesnt-show-up

Go into the `Tools` tab at the top, our `11` tools are listed. Click on
`list_users`: our docstring is its description and our type hints are its
schema, this is exactly what the AI receives. Then `Execute Tool`, the
`Results` show our accounts (one block
per account, then the same list again as `Structured Output`):

```json
{
  "id": 1,
  "username": "jean"
}
{
  "id": 2,
  "username": "marc"
}
```

Now click on `assign_user`, the Inspector built a form from our type hints
with a `task_id *` and a `username *` field. Put `1` and `ghost`, then
`Execute Tool`:

```txt
Tool Error
Error executing tool assign_user: 404 user not found
```

The API said `{"error":"user not found"}`, and this time it is an error for the
model, with the status code in front. This is the benefit again: we
wrote no interface, the Inspector is another host and it used our tools only
from their description. You can play with every tool, the `Call History` keeps
your runs, and the `Messages` on the right show each `TOOLS/CALL`.

#### Plug it into an AI agent

>[!NOTE]
>This part is the only one that needs an AI subscription (Claude, Cursor,
>Copilot...), everything before works without.

A host launches our server itself, so the only thing it needs is the command
that starts it, and most of them read the same JSON shape, from the
[SDK documentation](https://py.sdk.modelcontextprotocol.io/get-started/real-host/):
a `mcpServers` object, one entry per server with its `command`, its `args` and
the `env` that we gave to the Inspector with `-e`, here our account. Claude
Desktop reads it into `claude_desktop_config.json`, Cursor into
`.cursor/mcp.json`, Claude Code into `.mcp.json`. Let's write the one of
Claude Code at the top of the project, next to `api` and `todo-mcp`:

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

This file holds a password, so **NEVER** commit one with a real account into
it, `jean` / `password` is only for the workshop.

>[!WARNING]
>Most hosts launch the server from *their* working directory, so for them
>use absolute paths (`pwd` into `todo-mcp` gives it), the SDK documentation
>calls it "the single most common failure".

Here a relative path works, because Claude Code starts the server from the
folder where you launch it, so launch it from the top of the project. Claude
Code names the tools `mcp__<server>__<tool>`, so ours are
`mcp__todo__create_task`, `mcp__todo__assign_user`... and `mcp__todo` alone
means all the tools of the server, we use it with `--allowedTools` so the
agent doesn't ask before each call.

With the prompt below, the agent has what it needs: `register`, `create_task`,
`add_tag`, `add_comment` and `assign_user` to do the work, then `get_task` to
show the result. It picks the tools from our descriptions, so it may call them
in another order, or call others like `list_users`. We did not record a run
here, it needs an AI subscription.

`--mcp-config .mcp.json --strict-mcp-config` loads only the servers of our
file. Go back to the top of the project (`cd ..`), check that the API is still
running, and just launch it !

```shell
claude -p "Create an account for lucie (password: password), then create a task 'Fix the signup page' tagged urgent, comment 'the button does nothing on Firefox' on it, and assign lucie to it. Then show me the task." --mcp-config .mcp.json --strict-mcp-config --allowedTools "mcp__todo"
```
