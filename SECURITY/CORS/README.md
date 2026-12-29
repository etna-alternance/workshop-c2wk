# Cheat sheet for CORS

## CORS

### Preamble

Cross-origin resource sharing (CORS) is a mechanism that allows a web page to
access restricted resources from a server on a domain different than the domain
that served the web page.

By default, a page can't read the answers coming from another website, the
browser blocks them. Why ? Because your browser keeps your cookies, and it can
send them with a request even when it's another website that asks for it: if
any page could read any other website, the page of a random website that you
open could ask your mails or your bank, logged in as you, and read the answer.
So the browser protects the user, and it's the server that says, with HTTP
headers, which other websites it trusts.

You meet it as soon as the front and the API are not at the same address (here
2 ports are enough). If the same server gives both, or if a reverse proxy puts
them behind the same address, there is no CORS to configure.

In this workshop we will create a small todo list API with `Node.JS` on the
port `8080` and its front on the port `3000`, get blocked by the browser, and
unblock it with the `cors` package, looking at what it adds into the headers
of the answers.

### Workshop

Initialize the Node.JS project creating the `package.json`, with the `type`
field to be able to use `import` into our files, and install
[Express](https://expressjs.com/), it's the only thing we need to create our 2
servers:

```shell
npm init -y
npm pkg set type=module
npm i express
```

#### Define the API

At the top of the project let's create an `api.js` file, a complete API to
read, add and delete todos, kept into memory:

```js
// api.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

let todos = [{ id: 1, text: 'learn CORS' }]
let nextId = 2

app.get('/todos', (req, res) => {
    return res.status(200).json(todos)
})

app.post('/todos', (req, res) => {
    if (!req.body?.text)
        return res.sendStatus(400)

    const todo = { id: nextId++, text: req.body.text }
    todos.push(todo)

    return res.status(201).json(todo)
})

app.delete('/todos/:id', (req, res) => {
    todos = todos.filter((todo) => todo.id !== Number(req.params.id))

    return res.sendStatus(204)
})

app.listen(port, () => {
    console.log('api started on port', port)
})
```

Nothing about CORS here, it's a classic API. Now you can launch it !

```shell
node api.js
```

You can check that it works from another terminal:

```shell
curl http://localhost:8080/todos
curl -X POST http://localhost:8080/todos -H "Content-Type: application/json" -d '{"text": "buy milk"}'
```

```txt
[{"id":1,"text":"learn CORS"}]
{"id":2,"text":"buy milk"}
```

#### Define the front

Now we will create the page that uses the API, an `index.html` with an input
to add a todo, and the list where a click on a todo deletes it:

```html
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Workshop CORS</title>
</head>
<body>
    <input id="text">
    <button onclick="add()">Add</button>
    <ul id="todos"></ul>

    <script>
        const API = 'http://localhost:8080'

        async function load() {
            const res = await fetch(`${API}/todos`)
            const list = document.getElementById('todos')

            list.replaceChildren()
            for (const todo of await res.json()) {
                const item = document.createElement('li')
                item.textContent = todo.text
                item.onclick = () => remove(todo.id)
                list.append(item)
            }
        }

        async function add() {
            await fetch(`${API}/todos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: document.getElementById('text').value }),
            })
            load()
        }

        async function remove(id) {
            await fetch(`${API}/todos/${id}`, { method: 'DELETE' })
            load()
        }

        load()
    </script>
</body>
</html>
```

One function by route of our API: `load` does the `GET` and fills the list
(it's also called when the page opens), `add` does the `POST` and `remove` the
`DELETE`.

We need a server to serve this page, so let's create a `front.js` file:

```js
// front.js
import express from 'express'

const app = express()
const port = 3000

app.get('/', (req, res) => {
    return res.sendFile('index.html', { root: '.' })
})

app.listen(port, () => {
    console.log('front started on port', port)
})
```

Same as the API, but this time on the port `3000` and the only route sends our
`index.html`. Launch it into another terminal, the API must stay up:

```shell
node front.js
```

#### Get blocked

Open http://localhost:3000 into your browser, open the console (`F12`).

The list is empty, and you will have a pretty red error into the console, but
keep your calm and let's decrypt it !

```txt
Cross-Origin Request Blocked: The Same Origin Policy disallows reading the remote resource at http://localhost:8080/todos. (Reason: CORS header ‘Access-Control-Allow-Origin’ missing). Status code: 200.
```

- `Same Origin Policy`, the default rule of the browser: a page can only read
  the answers coming from its own origin, here `http://localhost:3000`.
- `CORS header ‘Access-Control-Allow-Origin’ missing`, the reason: the API
  never said that our page is allowed to read its answer.
- `Status code: 200`, the interesting part: the API received the request and
  answered correctly, it's the browser that refuses to give the answer to our
  page.

>[!NOTE]
>This error is the Firefox one, the other browsers say it with different words
>but you will always find `Access-Control-Allow-Origin` into it.
>
>An origin is 3 things together: the scheme, the hostname and the port, if one
>of them is different it's another origin. So `localhost:3000` and
>`localhost:8080` are 2 different origins.
>See more here: https://developer.mozilla.org/en-US/docs/Glossary/Origin

So, why did our `curl` work ? CORS is only applied by the browsers, `curl`
doesn't care about it. Keep in mind that CORS protects the users of a
browser, it doesn't protect your API from anyone.

Let's look at the headers of the answer, with `-i` to print them, and keep
only the lines with `Access-Control` into them:

```shell
curl -s -i http://localhost:8080/todos | grep Access-Control
```

Nothing, exactly what the browser told us: there is no
`Access-Control-Allow-Origin` into the answer.

#### Use the cors package

So the API has to say who can read its answers, and it says it with headers.
Let's look into the
[Express website](https://expressjs.com/en/resources/middleware/cors.html),
there is an official middleware for it, and at the top of the page you can see:

```shell
npm install cors
```

Let's add it into our `api.js`, with the origin of our front, here is the
whole file:

```js
// api.js
import express from 'express'
import cors from 'cors'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())
app.use(cors({ origin: 'http://localhost:3000' }))

let todos = [{ id: 1, text: 'learn CORS' }]
let nextId = 2

app.get('/todos', (req, res) => {
    return res.status(200).json(todos)
})

app.post('/todos', (req, res) => {
    if (!req.body?.text)
        return res.sendStatus(400)

    const todo = { id: nextId++, text: req.body.text }
    todos.push(todo)

    return res.status(201).json(todo)
})

app.delete('/todos/:id', (req, res) => {
    todos = todos.filter((todo) => todo.id !== Number(req.params.id))

    return res.sendStatus(204)
})

app.listen(port, () => {
    console.log('api started on port', port)
})
```

Only 2 new lines, the `import` and the `app.use`, our routes didn't change at
all. A middleware is a function executed before every route, and this one
doesn't touch our todos, it only adds headers into the answers.

Relaunch the API (`CTRL+C` then `node api.js`) and let's ask the same thing as
before:

```shell
curl -s -i http://localhost:8080/todos | grep Access-Control
```

```txt
Access-Control-Allow-Origin: http://localhost:3000
```

Here it is, the API now tells the browser "the page of `http://localhost:3000`
is allowed to read my answers", and the browser gives the answer to our page.

For the add and the delete, the package does a little bit more. Before a
request that is not a simple one (here a `POST` with JSON into it, and a
`DELETE`), the browser first asks the permission to the API with an `OPTIONS`
request, what we call the preflight:

>A CORS preflight request is a CORS request that checks to see if the CORS
>protocol is understood and a server is aware using specific methods and
>headers.
>
>https://developer.mozilla.org/en-US/docs/Glossary/Preflight_request

We never wrote any `OPTIONS` route, the `cors` package answers it for us.
Let's ask the same question as the browser before a `DELETE`:

```shell
curl -s -i -X OPTIONS http://localhost:8080/todos/1 -H "Origin: http://localhost:3000" -H "Access-Control-Request-Method: DELETE" | grep Access-Control
```

```txt
Access-Control-Allow-Origin: http://localhost:3000
Vary: Origin, Access-Control-Request-Headers
Access-Control-Allow-Methods: GET,HEAD,PUT,PATCH,POST,DELETE
```

The browser said "I'm `http://localhost:3000` and I want to do a `DELETE`",
and the API answers who is allowed and with which methods, `DELETE` is into
the list so the browser sends the real request just after (the `Vary` line is
only here for the caches, it came with our `grep` because it contains the
words). For the `POST`,
the browser also asks for the `Content-Type` header, and the package answers
it with an `Access-Control-Allow-Headers` header.

>[!TIP]
>By default the package allows all the methods and the headers that the
>browser asks for, you can restrict them with the `methods` and
>`allowedHeaders` options:
>https://expressjs.com/en/resources/middleware/cors.html#configuration-options

>[!WARNING]
>Without any option, `app.use(cors())` answers
>`Access-Control-Allow-Origin: *`, the `*` means that every website can read
>the answers of your API. It's fine for a public API, **NEVER** for an API with
>users data.

>[!NOTE]
>If your API uses cookies (a session, a JWT...), you will also need
>`credentials: true` into the options and `credentials: 'include'` into the
>`fetch`, we will not overexplain it here.

And if the headers are here, reload the page and just play with your todos !
