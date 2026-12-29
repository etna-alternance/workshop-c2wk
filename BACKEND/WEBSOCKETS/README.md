# Cheat sheet for WebSockets

## WebSockets

### Preamble

WebSocket is a communication protocol that opens a two-way channel between a
client and a server over a single TCP connection, standardized as
[RFC 6455](https://www.rfc-editor.org/rfc/rfc6455). Once the connection is
open, both sides can send a message whenever they want, the server doesn't
wait for a request anymore.

It starts as a normal HTTP request that asks the server to switch to another
protocol, and every browser has it built in with the `WebSocket` object.

HTTP only works one way: the client asks, the server answers, and a server
can't speak first. To know that a new message arrived, the simplest way for a
page is to ask again and again "anything new ?" (what we call polling), a full
HTTP request each time, mostly for nothing, with a message that arrives late.
WebSocket keeps one connection open and the server pushes when it has
something. The price: the server has to keep every connection open, and it's
a bit harder to scale than plain requests. So it's worth it when both sides
talk a lot (a chat, a game). If only the server talks (a notification, a
progress bar), there is something simpler, the
[Server-Sent Events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events).

In this workshop we will create a chat like WhatsApp: a server with `Node.JS`
on the port `8090`, using Express for the page and the `ws` package for the
WebSockets, with the messages, who is online and "Alice is typing...". The page
is given, we build the server.

### Workshop

Let's start the project, with the `package.json` and the packages we need:

```shell
npm init -y
npm pkg set type=module
npm i express@5.3.0 ws@8.23.1
```

- `npm init -y` creates the `package.json`.
- `npm pkg set type=module` lets us use `import` into our files.
- [Express](https://expressjs.com/) serves the page and
  [ws](https://github.com/websockets/ws) does the WebSockets.

>[!NOTE]
>You will often find [Socket.IO](https://socket.io/) too, it's a bigger
>library with its own protocol on top of WebSocket, we use `ws` because it's
>the closest to the real protocol.

#### The given page

The page is a lot of HTML and CSS that is not the subject, so it's given: take
the `public/index.html` file from the `cheat_project` folder of this workshop
and put it into a `public` folder at the top of your project.

```shell
mkdir public
cp <path to this workshop>/cheat_project/public/index.html public/
```

You can open it to look, but we only care about the few lines at the bottom of
the `<script>` that talk to the server, here they are:

```js
function connect() {
    socket = new WebSocket(`ws://${location.host}`)

    socket.onopen = () => {
        socket.send(JSON.stringify({ type: 'join', name }))
    }

    socket.onmessage = (event) => {
        const message = JSON.parse(event.data)

        if (message.type === 'message') {
            stopTyping(message.name)
            showMessage(message)
        }
        if (message.type === 'online')
            showOnline(message.names)
        if (message.type === 'typing' && message.name !== name)
            setTyping(message.name)
    }

    socket.onclose = () => {
        document.querySelector('header').textContent = 'Disconnected, reload the page'
    }
}
```

The `connect` function is called when you click on `Join`, so let's decrypt
it:

- `new WebSocket(...)` opens the connection, the url starts by `ws://` and not
  `http://` (`wss://` is the secured one, like `https://`), and
  `location.host` is the host of the page, here `localhost:8090`, so the
  server of the page is also the server of the socket.
- `socket.onopen` is called when the connection is ready, we send right away
  who we are.
- `socket.onmessage` is called every time the server sends something, the
  text is into `event.data`, and we draw it depending on its `type`.
- `socket.onclose` is called when the connection is lost, we will see it each
  time we relaunch the server.

And the 2 other places where the page sends something, when you submit a
message and when you type into the input (at most once per second, not on
every key):

```js
socket.send(JSON.stringify({ type: 'message', name, text: input.value }))
```

```js
socket.send(JSON.stringify({ type: 'typing', name }))
```

A WebSocket only carries text (or binary), it has no idea of what a "message"
or a "typing" is, so the `type` field is our own convention. Here are all the
messages of our chat:

```json
{ "type": "join", "name": "Alice" }
{ "type": "message", "name": "Alice", "text": "hello Bob" }
{ "type": "typing", "name": "Alice" }
{ "type": "online", "names": ["Alice", "Bob"] }
```

The page sends the first 3, and the last one will be sent by the server.

>[!WARNING]
>The page draws everything with `textContent`, **NEVER** put what comes from
>the socket into `innerHTML`, anybody connected could send HTML with
>JavaScript into it to every other tab.

#### Define the server

Let's look into the [ws README](https://github.com/websockets/ws#usage-examples),
the "Usage examples" part has a "Simple server" one:

>```js
>import { WebSocketServer } from 'ws';
>
>const wss = new WebSocketServer({ port: 8080 });
>
>wss.on('connection', function connection(ws) {
>  ws.on('error', console.error);
>
>  ws.on('message', function message(data) {
>    console.log('received: %s', data);
>  });
>
>  ws.send('something');
>});
>```
>
>https://github.com/websockets/ws#simple-server

Tho, this one opens its own port, and we want the socket and the page on the
same one. Just under it, the "External HTTP/S server" example gives an
existing server to `ws` instead:

>```js
>const wss = new WebSocketServer({ server });
>```
>
>https://github.com/websockets/ws#external-https-server

With Express, `app.listen` gives us back this server, so at the top of the
project let's create a `server.js` file:

```js
// server.js
import express from 'express'
import { WebSocketServer } from 'ws'

const app = express()
const port = process.env.PORT || 8090

app.use(express.static('public'))

const server = app.listen(port, () => {
    console.log('server started on port', port)
})

const wss = new WebSocketServer({ server })

wss.on('connection', (socket) => {
    socket.on('error', console.error)

    socket.on('message', (data) => {
        console.log('received:', data.toString())
        socket.send(data.toString())
    })
})
```

We've defined here:

- `app.use(express.static('public'))`, Express serves every file of the
  `public` folder, so our page is at `/`.
- `new WebSocketServer({ server })`, `ws` listens on the same port as Express,
  and takes only the requests that ask for a WebSocket.
- `wss.on('connection', ...)` is called for each new client, with its own
  `socket`, keep in mind that there is one `socket` per tab.
- `socket.on('message', ...)` is called for each message of this client, we
  print it and we send it back to the same client, for now.
- `socket.on('error', console.error)` is into every example of the doc,
  without it an error on one client would crash the whole server.

Let's understand the whole structure:

```tree
.
├── node_modules
├── package-lock.json
├── package.json
├── public
│   └── index.html      # the given page
└── server.js           # Express and ws, on the port 8090
```

Now you can launch your server !

```shell
node server.js
```

```txt
server started on port 8090
```

>[!NOTE]
>A WebSocket starts as a normal HTTP request that asks the server to switch
>protocol, the browser does it for us when the page calls `new WebSocket(...)`
>and `ws` answers it. The server replies with the status below, and from
>there what goes through this connection is not HTTP anymore:
>
>```txt
>HTTP/1.1 101 Switching Protocols
>Upgrade: websocket
>Connection: Upgrade
>Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
>```
>
>The `Sec-WebSocket-Accept` is the proof that the server understood
>WebSocket, computed from the random key that the client sends. The value
>above is the one of the example key of the RFC, so yours will be different
>at each connection, see more here:
>https://www.rfc-editor.org/rfc/rfc6455#section-1.3

#### Why not polling

Let's measure what we said into the preamble. At the top of the project let's
create a `compare.js` file, it starts its own little server on the port `8091`
and runs the same job two times for 10 seconds: a message appears on the
server after 3.3 seconds, and the client has to know it. First by asking
every second (polling), then with a WebSocket. It counts the requests, the
bytes that went through the connections and how late the message arrived:

```js
// compare.js
import http from 'http'
import WebSocket, { WebSocketServer } from 'ws'

const port = 8091
let last = null // the last message of the server
let requests = 0
let traffic = 0 // bytes through all the connections, in and out

const server = http.createServer((req, res) => {
    requests++
    res.end(JSON.stringify(last))
})
server.on('upgrade', () => requests++)
server.on('connection', (socket) => {
    socket.on('close', () => (traffic += socket.bytesRead + socket.bytesWritten))
})

const wss = new WebSocketServer({ server })

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// The server has a new message after 3.3 seconds
function publish() {
    setTimeout(() => {
        last = { text: 'hello', at: Date.now() }
        wss.clients.forEach((client) => client.send(JSON.stringify(last)))
    }, 3300)
}

function get(agent) {
    return new Promise((resolve) => {
        http.get({ port, agent }, (res) => {
            let body = ''
            res.on('data', (chunk) => (body += chunk))
            res.on('end', () => resolve(JSON.parse(body)))
        })
    })
}

async function polling() {
    const agent = new http.Agent({ keepAlive: true })
    let delay = null
    const timer = setInterval(async () => {
        const message = await get(agent)
        if (message && delay === null) delay = Date.now() - message.at
    }, 1000)
    publish()
    await wait(10000)
    clearInterval(timer)
    agent.destroy()
    return delay
}

async function websocket() {
    let delay = null
    const socket = new WebSocket(`ws://localhost:${port}`)
    socket.on('message', (data) => {
        delay = Date.now() - JSON.parse(data).at
    })
    publish()
    await wait(10000)
    socket.close()
    return delay
}

async function run(name, test) {
    last = null
    requests = 0
    traffic = 0
    const delay = await test()
    await wait(200) // let the connections close
    console.log(`${name}: ${requests} requests, ${traffic} bytes, message received ${delay} ms late`)
}

server.listen(port)
await run('polling every second', polling)
await run('websocket', websocket)
server.close()
wss.close()
```

The interesting parts are `polling` that does a `GET` every second and keeps
the first answer that is not empty, and `websocket` that opens one connection
and waits for the server to send. Let's run it, it takes 20 seconds:

```shell
node compare.js
```

```txt
polling every second: 9 requests, 1902 bytes, message received 704 ms late
websocket: 1 requests, 397 bytes, message received 1 ms late
```

Your numbers will be a bit different, tho the lesson is the same: polling
sends 9 requests (1 per second, only 1 of them teaches us something) and
the message waits for the next turn, between 0 and 1 second, while
the WebSocket is opened once and the message comes at the moment the server
has it. With a chat of 1000 users polling every second, that's 1000 requests
per second for nothing most of the time. Faster polling shortens the delay, but
multiplies the requests.

#### Send to everyone

Open http://localhost:8090 into 2 tabs, join as `Alice` into the first one
and as `Bob` into the second one, then send `hello Bob` from Alice.

Alice sees her message, Bob sees nothing. Look into the terminal of the
server:

```txt
server started on port 8090
received: {"type":"join","name":"Alice"}
received: {"type":"join","name":"Bob"}
received: {"type":"typing","name":"Alice"}
received: {"type":"message","name":"Alice","text":"hello Bob"}
```

The server received everything, tho it only answers to the `socket` that sent
it, Bob's `socket` is never used. We have to send it to every client, and the
ws README has an example for it, "Server broadcast":

>```js
>import WebSocket, { WebSocketServer } from 'ws';
>
>const wss = new WebSocketServer({ port: 8080 });
>
>wss.on('connection', function connection(ws) {
>  ws.on('error', console.error);
>
>  ws.on('message', function message(data, isBinary) {
>    wss.clients.forEach(function each(client) {
>      if (client.readyState === WebSocket.OPEN) {
>        client.send(data, { binary: isBinary });
>      }
>    });
>  });
>});
>```
>
>https://github.com/websockets/ws#server-broadcast

The interesting part is `wss.clients`, the server keeps for us the list of all
the connected sockets, so we loop on it, and `client.readyState` checks that
this client is still connected before sending. Let's put it into our
`server.js`:

```js
// server.js
import express from 'express'
import WebSocket, { WebSocketServer } from 'ws'

const app = express()
const port = process.env.PORT || 8090

app.use(express.static('public'))

const server = app.listen(port, () => {
    console.log('server started on port', port)
})

const wss = new WebSocketServer({ server })

wss.on('connection', (socket) => {
    socket.on('error', console.error)

    socket.on('message', (data) => {
        console.log('received:', data.toString())

        wss.clients.forEach((client) => {
            if (client.readyState === WebSocket.OPEN)
                client.send(data.toString())
        })
    })
})
```

>[!WARNING]
>Keep the `.toString()`: `data` is a `Buffer`, and `ws` sends a `Buffer` as
>binary, the page then receives a `Blob` and not a text, and fails on the
>`JSON.parse`. You can see it into the console of the browser (`F12`), here the
>one of Firefox:
>
>```txt
>SyntaxError: JSON.parse: unexpected character at line 1 column 2 of the JSON data
>```
>
>That's what the `{ binary: isBinary }` of the doc is for, we just send text.

Relaunch the server (`CTRL+C` then `node server.js`), the 2 tabs now say
`Disconnected, reload the page`, so reload them and join again.

Now when Alice sends a message, Bob receives it, and when Alice types, Bob
sees `Alice is typing...` without anything more to do: the page already sends
the `typing` messages, and the server broadcasts them like the others, it
doesn't even look at the `type`.

#### Who is online

For the online list, the server has to remember which name goes with which
socket, and to tell everyone when it changes. So this time the server reads
the `type` of the message, let's replace the whole `server.js`:

```js
// server.js
import express from 'express'
import WebSocket, { WebSocketServer } from 'ws'

const app = express()
const port = process.env.PORT || 8090

app.use(express.static('public'))

const server = app.listen(port, () => {
    console.log('server started on port', port)
})

const wss = new WebSocketServer({ server })

function broadcast(message) {
    const data = JSON.stringify(message)

    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN)
            client.send(data)
    })
}

function sendOnline() {
    const names = [...wss.clients].map((client) => client.name)
    broadcast({ type: 'online', names })
}

wss.on('connection', (socket) => {
    socket.on('error', console.error)

    socket.on('message', (data) => {
        const message = JSON.parse(data)

        if (message.type === 'join') {
            socket.name = message.name
            return sendOnline()
        }

        broadcast(message)
    })
})
```

Same as the previous, but this time:

- `broadcast` is our loop of the previous step, it takes an object and sends
  it as JSON to every client, so `JSON.stringify` gives a text and not a
  `Buffer` anymore.
- On a `join`, we write the name directly onto the `socket` object with
  `socket.name`, it's a JavaScript object like another, then `sendOnline`
  sends the names of all the `wss.clients` to everyone.
- The `message` and `typing` ones are broadcast as before.

Relaunch the server, reload the 2 tabs and join again, both of them have
`Alice` and `Bob` into the `Online` list.

Now close the tab of Alice. Bob still sees `Alice` online, forever.

The server never told anyone that Alice left, we only send the list on a
`join`. The socket of Alice is closed, so `ws` already removed it from
`wss.clients`, we just have to send the list again at this moment, with the
`close` event of the socket, here is the whole `server.js` with it:

```js
// server.js
import express from 'express'
import WebSocket, { WebSocketServer } from 'ws'

const app = express()
const port = process.env.PORT || 8090

app.use(express.static('public'))

const server = app.listen(port, () => {
    console.log('server started on port', port)
})

const wss = new WebSocketServer({ server })

function broadcast(message) {
    const data = JSON.stringify(message)

    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN)
            client.send(data)
    })
}

function sendOnline() {
    const names = [...wss.clients].map((client) => client.name)
    broadcast({ type: 'online', names })
}

wss.on('connection', (socket) => {
    socket.on('error', console.error)

    socket.on('message', (data) => {
        const message = JSON.parse(data)

        if (message.type === 'join') {
            socket.name = message.name
            return sendOnline()
        }

        broadcast(message)
    })

    socket.on('close', () => sendOnline())
})
```

>[!NOTE]
>Closing a tab sends a "close" message on the socket, but a cable pulled out
>or a laptop going to sleep doesn't, and the server would keep the socket
>forever. The ws README solves it with ping and pong messages, we will not
>overexplain it here, you may check this:
>
> - https://github.com/websockets/ws#how-to-detect-and-close-broken-connections

Relaunch the server, open http://localhost:8090 into 2 tabs, join as `Alice`
and `Bob`, type, send, close one of them, and if Bob sees Alice leaving, you
have your chat, just launch it !

```shell
node server.js
```
