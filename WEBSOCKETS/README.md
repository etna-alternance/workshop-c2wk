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

In this workshop we will create a chat like WhatsApp: a server with `Node.JS`
on the port `8090`, using Express for the page and the `ws` package for the
WebSockets, with the messages, who is online and "Alice is typing...". The page
is given, we build the server.

### Workshop

Initialize the Node.JS project creating the `package.json`, with the `type`
field to be able to use `import` into our files:

```shell
npm init -y
npm pkg set type=module
```

Then install [Express](https://expressjs.com/) to serve the page and
[ws](https://github.com/websockets/ws) for the WebSockets:

```shell
npm i express@5.3.0 ws@8.23.1
```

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

You can open it to look, tho we only care about the few lines at the bottom of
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

#### The handshake by hand

Before opening the page, let's see what a WebSocket really is. As we said, it
starts as a normal HTTP request, with a few headers to ask the server to
switch, so we can do it by hand with `curl` from another terminal:

```shell
curl -i -N -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" -H "Sec-WebSocket-Version: 13" http://localhost:8090/
```

```txt
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

```

And `curl` doesn't give you the hand back, the connection stays open, this is
the whole point. Let's decrypt what we sent and what we received:

- `Connection: Upgrade` and `Upgrade: websocket`, we ask the server to stop
  talking HTTP on this connection and to talk WebSocket instead.
- `Sec-WebSocket-Version: 13`, the version of the protocol, the only one used
  today.
- `Sec-WebSocket-Key`, a random value in base64 chosen by the client, here the
  one of the RFC example.
- `101 Switching Protocols`, the server accepts, from now on what goes through
  this connection is not HTTP anymore.
- `Sec-WebSocket-Accept`, the proof that the server really understood
  WebSocket: it's computed from our key.

>[!NOTE]
>The RFC gives the recipe: our key followed by a fixed
>`258EAFA5-E914-47DA-95CA-C5AB0DC85B11`, hashed with SHA-1, then in base64.
>You can check it:
>
>```shell
>node -e "console.log(require('crypto').createHash('sha1').update('dGhlIHNhbXBsZSBub25jZQ==258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64'))"
>```
>
>```txt
>s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
>```
>
> See more here: https://www.rfc-editor.org/rfc/rfc6455#section-1.3

The browser does exactly this when the page calls `new WebSocket(...)`, then
both sides send small frames on this open connection. Without WebSocket, the
page would have to ask `GET /messages` to the server every second (what we
call polling): a full HTTP request with all its headers each time, mostly for
nothing, and a message that arrives up to one second late.

Stop the `curl` with `CTRL+C`.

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
>`JSON.parse` (this error is the Firefox one):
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
`close` event of the socket:

```js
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
