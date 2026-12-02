# Cheat sheet for CORS

## CORS

### Preamble

Cross-origin resource sharing (CORS) is a mechanism that allows a web page to
access restricted resources from a server on a domain different than the domain
that served the web page.

It's the browser that applies it, reading HTTP headers sent by the server; by
default a page can't read the answers of another website, the server has to
say who is allowed.

In this workshop we will create 2 servers with `Node.JS`, an API on the port
`8080` and a front on the port `3000`, get blocked by the browser, and then
unblock ourselves, first by hand and then with the `cors` package.

### Workshop

Initialize the Node.JS project creating the `package.json`

```shell
npm init -y
```

It's a small file, nothing to remove here, tho we need one more field into it,
the `type` one, to be able to use `import` into our files:

```shell
npm pkg set type=module
```

Then install [Express](https://expressjs.com/), it's the only thing we need to
create our 2 servers:

```shell
npm i express
```

#### Define the API

At the top of the project let's create an `api.js` file, it's pretty straight
forward, an API with only one route:

```js
// api.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

app.get('/hello', (req, res) => {
    return res.status(200).json({ message: 'hello from the api' })
})

app.listen(port, () => {
    console.log('api started on port', port)
})
```

We've defined here a `GET /hello` route that answers a JSON message, on the
port `8080`. Now you can launch your API !

```shell
node api.js
```

You can check that it answers from another terminal:

```shell
curl http://localhost:8080/hello
```

```txt
{"message":"hello from the api"}
```

#### Define the front

Now we will create the page that is going to call the API, an `index.html`
with a button:

```html
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Workshop CORS</title>
</head>
<body>
    <button onclick="hello()">GET /hello</button>
    <pre id="result"></pre>

    <script>
        const API = 'http://localhost:8080'

        async function hello() {
            const res = await fetch(`${API}/hello`)
            document.getElementById('result').textContent = await res.text()
        }
    </script>
</body>
</html>
```

When you click on the button, the `hello` function does a `fetch` to our API
and puts the answer into the `<pre>`, that's all.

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

Let's understand the whole structure:

```tree
.
├── api.js              # the API, on the port 8080
├── front.js            # the server of the page, on the port 3000
├── index.html          # the page that calls the API
├── node_modules
├── package-lock.json
└── package.json
```

#### Get blocked

Open http://localhost:3000 into your browser, open the console (`F12`) and
click on the button.

Nothing into the page, and you will have a pretty red error into the console,
but keep your calm and let's decrypt this long error !

```txt
Cross-Origin Request Blocked: The Same Origin Policy disallows reading the remote resource at http://localhost:8080/hello. (Reason: CORS header ‘Access-Control-Allow-Origin’ missing). Status code: 200.
```

- `Same Origin Policy`, the default rule of the browser: a page can only read
  the answers coming from its own origin.
- `http://localhost:8080/hello`, what our page tried to read.
- `CORS header ‘Access-Control-Allow-Origin’ missing`, the reason: the API
  never said that our page is allowed to read its answer.
- `Status code: 200`, the interesting part: the API received the request and
  answered correctly, it's the browser that refuses to give the answer to our
  page.

>[!NOTE]
>This error is the Firefox one, the other browsers say it with different words
>but you will always find `Access-Control-Allow-Origin` into it.

>[!NOTE]
>An origin is 3 things together: the scheme, the hostname and the port. If one
>of them is different, it's another origin.
>
> - `http://localhost:3000` and `http://localhost:3000/whatever` -> same origin
> - `http://localhost:3000` and `http://localhost:8080` -> different port
> - `http://localhost:3000` and `https://localhost:3000` -> different scheme
>
> See more here: https://developer.mozilla.org/en-US/docs/Glossary/Origin

So, why did our `curl` work ? CORS is only applied by the browsers, `curl`
doesn't care about it. Let's do it again with the `-i` option to see the
headers of the answer:

```shell
curl -i http://localhost:8080/hello
```

```txt
HTTP/1.1 200 OK
X-Powered-By: Express
Content-Type: application/json; charset=utf-8
Content-Length: 32
```

We can easily see that there is no `Access-Control-Allow-Origin` here, exactly
what the browser told us.

#### Allow our origin by hand

So the API has to say who can read its answers, and it says it with a header.
Let's put it by hand first to understand what happens, with a middleware into
the `api.js`, before the routes:

```js
app.use((req, res, next) => {
    console.log(req.method, req.url)

    res.setHeader('Access-Control-Allow-Origin', 'http://localhost:3000')
    next()
})
```

This function is executed before every route: it prints the request (we will
need it just after), puts the header into the answer, here with the origin of
our front, and `next()` lets the request continue to the route.

Relaunch the API (`CTRL+C` then `node api.js`), reload the page and click on
the button, the message is here !

>[!WARNING]
>You will see `Access-Control-Allow-Origin: *` everywhere on internet, the `*`
>means that every website can read the answers of your API. It's fine for a
>public API, **NEVER** for an API with users data.

#### The preflight request

Now let's send data to the API, add a `POST /hello` route into the `api.js`:

```js
app.post('/hello', (req, res) => {
    const name = req.body?.name || "default_name"

    return res.status(200).json({ message: `hello ${name}` })
})
```

And a second button with its function into the `index.html`:

```html
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Workshop CORS</title>
</head>
<body>
    <button onclick="hello()">GET /hello</button>
    <button onclick="send()">POST /hello</button>
    <pre id="result"></pre>

    <script>
        const API = 'http://localhost:8080'

        async function hello() {
            const res = await fetch(`${API}/hello`)
            document.getElementById('result').textContent = await res.text()
        }

        async function send() {
            const res = await fetch(`${API}/hello`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: 'etna' }),
            })
            document.getElementById('result').textContent = await res.text()
        }
    </script>
</body>
</html>
```

Relaunch the API, reload the page and click on the new button, blocked again:

```txt
Cross-Origin Request Blocked: The Same Origin Policy disallows reading the remote resource at http://localhost:8080/hello. (Reason: header ‘content-type’ is not allowed according to header ‘Access-Control-Allow-Headers’ from CORS preflight response).
```

Tho, our header is still here, so what is this preflight ? Look into the
terminal of the API:

```txt
OPTIONS /hello
```

We never sent any `OPTIONS` request, the browser did it for us, and our `POST`
is not even here.

>A CORS preflight request is a CORS request that checks to see if the CORS
>protocol is understood and a server is aware using specific methods and
>headers.
>
>https://developer.mozilla.org/en-US/docs/Glossary/Preflight_request

So before a request that is not a basic one (here a `POST` with JSON into it),
the browser first asks the permission to the API, with 2 questions into the
headers of the `OPTIONS` request, and it's waiting for 2 headers into the
answer:

- `Access-Control-Request-Method: POST` -> `Access-Control-Allow-Methods`
- `Access-Control-Request-Headers: content-type` -> `Access-Control-Allow-Headers`

We only answer `Access-Control-Allow-Origin` for now, so let's add the two
others into our middleware:

```js
app.use((req, res, next) => {
    console.log(req.method, req.url)

    res.setHeader('Access-Control-Allow-Origin', 'http://localhost:3000')   // who can call the API
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST')              // with which methods
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')           // with which headers
    next()
})
```

Relaunch the API and click again on the button, the message is into the page
and this time we can see both requests into the terminal of the API, the
preflight and then the real one:

```txt
OPTIONS /hello
POST /hello
```

>[!NOTE]
>We didn't define any `OPTIONS` route, Express answers it by itself for the
>routes that exist, our middleware only adds the headers into this answer.
>
>And there was no preflight for our first button because a `GET` without any
>custom header is what we call a "simple request", the browser sends it
>directly. We will not overexplain every case, you may check this:
>
> - https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS

#### Use the cors package

We now know what is behind, so we can stop doing it by hand. Let's look into
the [Express website](https://expressjs.com/en/resources/middleware/cors.html),
there is an official middleware for it, and at the top of the page you can see:

```shell
npm install cors
```

Let's scrap the doc to find the options we need:
- https://expressjs.com/en/resources/middleware/cors.html#configuration-options

From there we can replace our middleware by the `cors` one, here is the whole
`api.js`:

```js
// api.js
import express from 'express'
import cors from 'cors'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

app.use(cors({
    origin: 'http://localhost:3000',    // who can call the API
    methods: ['GET', 'POST'],           // with which methods
    allowedHeaders: ['Content-Type'],   // with which headers
}))

app.get('/hello', (req, res) => {
    return res.status(200).json({ message: 'hello from the api' })
})

app.post('/hello', (req, res) => {
    const name = req.body?.name || "default_name"

    return res.status(200).json({ message: `hello ${name}` })
})

app.listen(port, () => {
    console.log('api started on port', port)
})
```

Same as the previous, but this time the package writes the headers for us:

- `origin` -> `Access-Control-Allow-Origin`
- `methods` -> `Access-Control-Allow-Methods`
- `allowedHeaders` -> `Access-Control-Allow-Headers`

>[!TIP]
>`origin` can also be an array if you have more than one front.

>[!NOTE]
>This part is optional but recommended
>
>If your API uses cookies (a session, a JWT...), the browser doesn't send them
>to another origin by default, you have to ask for it into the `fetch`:
>
>```js
>const res = await fetch(`${API}/hello`, { credentials: 'include' })
>```
>
>And the API must accept it, otherwise you are blocked one more time:
>
>```txt
>Cross-Origin Request Blocked: The Same Origin Policy disallows reading the remote resource at http://localhost:8080/hello. (Reason: expected ‘true’ in CORS header ‘Access-Control-Allow-Credentials’).
>```
>
>```js
>app.use(cors({
>    origin: 'http://localhost:3000',    // who can call the API
>    methods: ['GET', 'POST'],           // with which methods
>    allowedHeaders: ['Content-Type'],   // with which headers
>    credentials: true,                  // with the cookies
>}))
>```
>
> Keep in mind that the browser refuses the `*` origin when you use the
> credentials, you have to put the real origin of your front.

Relaunch the API, you can check the headers without the browser using this
command:

```shell
curl -i http://localhost:8080/hello
```

```txt
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:3000
Vary: Origin
```

And if the header is here, reload the page and just click on both buttons !
