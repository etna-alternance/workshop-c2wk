# Cheat sheet for gRPC & QUIC

## gRPC

### Preamble

gRPC is an open source RPC (Remote Procedure Call) framework created by Google:
instead of building an URL and a JSON by hand, the client calls a function of
another machine as if it was a local one. The contract between both sides is
written once into a `.proto` file ([Protocol Buffers](https://protobuf.dev/)),
the messages are sent in a binary format, and everything goes through HTTP/2.

Why do we need it ? With REST, each call is an URL and a JSON text that both
sides write and read by hand, nobody checks that the client and the server
agree on it, and the JSON repeats the name of every field into every answer.
gRPC gives a contract that generates the calls, and sends the data smaller. The
price is that the messages are binary, so you can't read them with `curl` or a
browser, and both sides need the `.proto` file.

In this workshop we will create a small user service with `Node.JS`, using
`@grpc/grpc-js` and `@grpc/proto-loader`: a gRPC server on the port `50051`, a
client, and the very same service also exposed in classic REST/JSON over
HTTP/1.1 on the port `8070`. Then we will compare both for real.

### Workshop

Let's start the Node.JS project in one block: the folder, the `package.json`,
the `type` field to be able to use `import` into our files, and the packages
we need:

```shell
mkdir grpc-quic
cd grpc-quic
npm init -y
npm pkg set type=module
npm i express@5.3.0 @grpc/grpc-js@1.14.7 @grpc/proto-loader@0.8.1
```

- `npm pkg set type=module` lets us use `import`.
- [Express](https://expressjs.com/) is for the REST part.
- [`@grpc/grpc-js`](https://github.com/grpc/grpc-node) is the gRPC
  implementation, written in JavaScript, and `@grpc/proto-loader` reads a
  `.proto` file for it.

#### Define the contract

Everything starts from the contract, so at the top of the project let's create
a `users.proto` file:

```proto
syntax = "proto3";

package users;

service UserService {
    rpc GetUser (UserRequest) returns (User);
    rpc ListUsers (ListRequest) returns (UserList);
}

message UserRequest {
    int32 id = 1;
}

message ListRequest {
    int32 count = 1;
}

message User {
    int32 id = 1;
    string name = 2;
    string email = 3;
    int32 age = 4;
    bool active = 5;
}

message UserList {
    repeated User users = 1;
}
```

We've defined here:

- `syntax = "proto3"`, the version of the language, the one everybody uses.
- `package users`, the namespace, it will be a part of the name of our calls.
- `service UserService`, the list of the functions that the server offers, we
  have two: `GetUser` to get one user and `ListUsers` to get many of them.
- `message`, the shape of the data we send and receive, each `rpc` has one
  message for its parameters and one for its answer.
- `repeated`, a list of messages.

Look at the `= 1`, `= 2`... at the end of each field, it's the most important
thing of the file. Let's look into the
[Protobuf documentation](https://protobuf.dev/programming-guides/proto3/#assigning):

>The given number must be unique among all fields for that message.
>
>Field numbers should never be reused.
>
>https://protobuf.dev/programming-guides/proto3/#assigning

They are what goes on the wire instead of the name of the field, so never
change or reuse one on a contract that is already used: an old client would
read a field as another one.

#### Fake data

We don't need a database to compare protocols, so at the top of the project
let's create a `users.js` file, the same user is always built from its `id`,
and both servers will use it:

```js
// users.js
// Fake data shared by the gRPC server and the REST one: no database, the
// same user is always built from its id.
export function makeUser(id) {
    return {
        id,
        name: `User number ${id}`,
        email: `user${id}@etna.example`,
        age: 18 + (id % 50),
        active: id % 2 === 0
    }
}

export function makeUsers(count) {
    return Array.from({ length: count }, (_, i) => makeUser(i + 1))
}
```

#### Serve it twice

Now the `server.js` file, it starts the REST server and the gRPC one in the
same process, calling the same two functions:

```js
// server.js
import express from 'express'
import * as grpc from '@grpc/grpc-js'
import * as protoLoader from '@grpc/proto-loader'
import { makeUser, makeUsers } from './users.js'

// REST / JSON over HTTP/1.1
const app = express()
const port = process.env.PORT || 8070

app.get('/users/:id', (req, res) => {
    res.json(makeUser(Number(req.params.id)))
})

app.get('/users', (req, res) => {
    res.json({ users: makeUsers(Number(req.query.count) || 10) })
})

app.listen(port, () => {
    console.log('REST server started on port', port)
})

// gRPC / protobuf over HTTP/2
const definition = protoLoader.loadSync('users.proto')
const { users } = grpc.loadPackageDefinition(definition)
const grpcPort = process.env.GRPC_PORT || 50051

const grpcServer = new grpc.Server()

grpcServer.addService(users.UserService.service, {
    getUser: (call, callback) => {
        callback(null, makeUser(call.request.id))
    },
    listUsers: (call, callback) => {
        callback(null, { users: makeUsers(call.request.count || 10) })
    }
})

grpcServer.bindAsync(`0.0.0.0:${grpcPort}`, grpc.ServerCredentials.createInsecure(), () => {
    console.log('gRPC server started on port', grpcPort)
})
```

The REST part is the Express you already know, so let's decrypt the gRPC one:

- `protoLoader.loadSync('users.proto')` reads our contract, and
  `grpc.loadPackageDefinition` gives back `users.UserService`, named after the
  `package` and the `service` of the file.
- `grpcServer.addService(...)` links each `rpc` of the contract to a function,
  the names are the ones of the contract with a lowercase first letter. The
  request is into `call.request`, and we answer with `callback(error, message)`.
- `createInsecure()` means no TLS, it's enough on our machine, gRPC is
  most of the time used between servers.

Now you can launch your server !

```shell
node server.js
```

```txt
REST server started on port 8070
gRPC server started on port 50051
```

#### Call it

From another terminal, the REST one is a simple `curl`:

```shell
curl localhost:8070/users/1
```

```txt
{"id":1,"name":"User number 1","email":"user1@etna.example","age":19,"active":false}
```

For the gRPC one we need a client, the one that comes from the contract. At the
top of the project let's create a `client.js` file:

```js
// client.js
import * as grpc from '@grpc/grpc-js'
import * as protoLoader from '@grpc/proto-loader'

const definition = protoLoader.loadSync('users.proto')
const { users } = grpc.loadPackageDefinition(definition)

const client = new users.UserService(
    process.env.GRPC_TARGET || 'localhost:50051',
    grpc.credentials.createInsecure()
)

client.getUser({ id: 1 }, (error, user) => {
    if (error) {
        console.error('error:', error.message)
        process.exit(1)
    }
    console.log(user)
    client.close()
})
```

The call is `client.getUser(...)`, there is no URL and no `JSON.parse`, we give
an object and we get an object.

```shell
node client.js
```

```txt
{
  id: 1,
  name: 'User number 1',
  email: 'user1@etna.example',
  age: 19,
  active: false
}
```

#### Compare them

Let's measure for real, at the top of the project let's create a `bench.js`
file. It compares the size of the same answer in JSON and in protobuf, then the
time of `2000` calls one after the other, with REST and with gRPC:

```js
// bench.js
import * as grpc from '@grpc/grpc-js'
import * as protoLoader from '@grpc/proto-loader'
import { makeUser, makeUsers } from './users.js'

const calls = Number(process.env.CALLS) || 2000
const rest = process.env.REST_URL || 'http://localhost:8070'

const definition = protoLoader.loadSync('users.proto')
const { users } = grpc.loadPackageDefinition(definition)
const service = users.UserService.service
const client = new users.UserService(
    process.env.GRPC_TARGET || 'localhost:50051',
    grpc.credentials.createInsecure()
)

// size of the same answer, as JSON and as protobuf
const jsonSize = (object) => Buffer.byteLength(JSON.stringify(object))
const protoSize = (object) => service.GetUser.responseSerialize(object).length

const one = makeUser(1)
const list = { users: makeUsers(100) }
console.log('one user    JSON', jsonSize(one), 'bytes, protobuf', protoSize(one), 'bytes')
console.log('100 users   JSON', jsonSize(list), 'bytes, protobuf', service.ListUsers.responseSerialize(list).length, 'bytes')

// one call after the other, like a client that needs each answer to go on
async function timeIt(name, call) {
    const start = performance.now()
    for (let i = 0; i < calls; i++) await call(i + 1)
    const ms = performance.now() - start
    console.log(name.padEnd(10), calls, 'calls in', Math.round(ms), 'ms,', (ms / calls).toFixed(2), 'ms per call')
}

const grpcGet = (id) => new Promise((resolve, reject) => {
    client.getUser({ id }, (error, user) => error ? reject(error) : resolve(user))
})
const restGet = async (id) => (await fetch(`${rest}/users/${id}`)).json()

// warm up, so the first connection is not counted
await grpcGet(1)
await restGet(1)

await timeIt('REST', restGet)
await timeIt('gRPC', grpcGet)
client.close()
```

The sizes come from the `responseSerialize` function that `@grpc/grpc-js` keeps
for each `rpc`, it turns our object into the protobuf bytes that go on the
wire, and the times are the loops of the two clients. With your server still
running:

```shell
node bench.js
```

```txt
one user    JSON 84 bytes, protobuf 41 bytes
100 users   JSON 8737 bytes, protobuf 4484 bytes
REST       2000 calls in 571 ms, 0.29 ms per call
gRPC       2000 calls in 513 ms, 0.26 ms per call
```

Two things to read here. The size is clear: protobuf is about half of the JSON,
for one user and for a hundred (those are the messages only, the HTTP headers
come on top of both). The time is not: on our machine, REST and gRPC are close,
run it a few times, gRPC is often a bit ahead, and never by a lot.

So no, gRPC is not magically faster. Here the client and the server are on the
same machine, there is no network between them, so there is no latency to save
and no bandwidth to fill, and most of the time is Node.JS itself building
objects. What changes on the network side comes from the version of HTTP under
it, and we will measure it in the second part, on our REST service. Here is what
changes, by protocol:

- HTTP/1.1 sends text, headers included, again and again, and one connection
  does one request at a time, so a client that wants to go faster opens more
  connections (a browser opens up to 6 per server).
- HTTP/2, the one used by gRPC, sends binary frames, compresses the headers,
  and puts many requests (called streams) on one single connection at the same
  time. That's called multiplexing.
- Protobuf sends the number of each field instead of its name, so it's smaller.

---
## QUIC

### Preamble

QUIC is a transport protocol standardized as
[RFC 9000](https://www.rfc-editor.org/rfc/rfc9000), it was created at Google
then taken by the IETF. Instead of TCP it runs on top of UDP, and the encryption
(TLS 1.3) is a part of it. HTTP/3, defined in
[RFC 9114](https://www.rfc-editor.org/rfc/rfc9114), is simply HTTP over QUIC.

HTTP/2 fixed the problem of HTTP/1.1 at the HTTP level (many requests on one
connection) but it still runs on TCP, and two problems come from TCP:

The first one is the setup. To get a first answer with HTTPS over TCP, the
client needs 3 round trips (RTT): one for TCP, one for TLS 1.3, and one for the
request itself. QUIC does the transport and TLS in the same round trip, so it
needs 2.

The second one is the head-of-line blocking. TCP gives the bytes in order, and
has no idea that they are many requests mixed together. If one packet is lost,
TCP holds everything after it until it's sent again, so all the streams of
HTTP/2 wait for the one that was hurt. In QUIC the streams are independent, a
lost packet only blocks the stream it belongs to.

The price is that UDP is blocked or throttled on some networks (a browser then
falls back to HTTP/2), and that servers and tools with HTTP/3 are still few, as
we will see.

```txt
HTTP/1.1 and HTTP/2 (TCP + TLS 1.3)       HTTP/3 (QUIC)

client                server              client                server
  |---- SYN ------------->|                 |-- Initial (TLS hello) -->|
  |<--- SYN/ACK ----------|                 |<-- handshake done -------|
  |---- TLS hello ------->|                 |-- GET /users/1 --------->|
  |<--- TLS done ---------|                 |<-- 200 ------------------|
  |---- GET /users/1 ---->|
  |<--- 200 --------------|                 2 round trips

  3 round trips
```

In this workshop we will serve our REST service over HTTP/3 and we will measure
for real the 3 versions of HTTP on the same requests, adding latency and packet
loss on purpose. We have to find a server that speaks HTTP/3 first, and the
choice is not so big today.

### Workshop

Node.JS has a `node:quic` module on its way, so let's see if it's here. We use
the Docker image `node:26-alpine`, no need to install anything:

```shell
docker run --rm node:26-alpine node --experimental-quic -e "import('node:quic').catch(e => console.log(e.message))"
```

```txt
No such built-in module: node:quic
```

Not available into `Node 26`, even with the flag. So we need something else,
and the simplest is [Caddy](https://caddyserver.com/), a web server with HTTP/3
built in, in front of our REST service. For the client we need a `curl` built
with HTTP/3, so the `curl` of your machine will most probably not do it, we will
see that in a minute.

#### The certificate

QUIC doesn't exist without TLS, so we need a certificate, and as for any HTTPS
we sign it ourselves for `localhost`, the same way as into the reverse proxy
workshop:

```shell
mkdir certs
openssl req -x509 -newkey rsa:2048 -nodes -days 365 -keyout certs/localhost.key -out certs/localhost.crt -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost" 2>/dev/null
```

You now have the certificate `certs/localhost.crt` and its private key
`certs/localhost.key` (**NEVER** commit a `.key` file), so let's keep it out of
git, with `node_modules` too:

```shell
printf 'node_modules\ncerts\n' > .gitignore
```

#### Define Caddy

The Caddyfile that the image gives us is a file server with a lot of comments,
and we don't need it. We keep the address of the site and the reverse proxy, we
use our own certificate, and we put our REST service behind. At the top of the
project let's create a `Caddyfile`:

```txt
localhost {
    tls /certs/localhost.crt /certs/localhost.key
    reverse_proxy app:8070
}
```

The site is `localhost`, `tls` gives our certificate (Caddy would create its own
one, but we want to know where it comes from), and `reverse_proxy app:8070`
sends everything to our REST service, that will be named `app`. Where is
HTTP/3 ? Let's look into the
[Caddy documentation](https://caddyserver.com/docs/caddyfile/options#protocols)
of the global option `protocols`:

>The space-separated list of HTTP protocols to support.
>Default: h1 h2 h3
>
>https://caddyserver.com/docs/caddyfile/options#protocols

So we have nothing to write, the three versions of HTTP are on by default.

#### Run it in Docker

Our app has to run in a container to be behind Caddy, so at the top of the
project let's create a `Dockerfile`:

```dockerfile
FROM node:26-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY users.proto users.js server.js ./

CMD ["node", "server.js"]
```

We copy the `package.json` files first and run `npm ci` before copying our
code, so Docker doesn't install everything again when only the code changes.

Stop your `node server.js` of the first part if it still runs, and let's create
the `compose.yml` file with our two services:

```yaml
services:
  app:
    build: .

  caddy:
    image: caddy:2.11.9-alpine
    ports:
      - "8443:443/tcp"
      - "8443:443/udp"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - ./certs:/certs:ro
    depends_on:
      - app
```

Look at the ports: `8443` is published twice. HTTP/1.1 and HTTP/2 come in by
TCP, but HTTP/3 is UDP, if you forget the second line it will never work. Also
`app` publishes nothing, only Caddy can talk to it.

```shell
docker compose up -d --build
```

```shell
curl -I --cacert certs/localhost.crt https://localhost:8443/users/1
```

```txt
HTTP/2 200 
alt-svc: h3=":443"; ma=2592000
content-type: application/json; charset=utf-8
date: Sat, 12 Dec 2026 22:26:47 GMT
etag: W/"54-id1xmeAAU2KDOCH/WV/6nZf31AM"
via: 1.1 Caddy
x-powered-by: Express
content-length: 84
```

It works over HTTP/2 (we asked nothing so `curl` chose the best that it knows),
and Caddy answers with a header: `alt-svc: h3=":443"`. It means "I also speak
HTTP/3 on the UDP port `443`, you can use it for the next 30 days" (it's the port
inside the container, Caddy has no idea that we publish it on `8443`). It's how a
browser learns about HTTP/3: it always starts with TCP, then switches when it
sees this header. To try HTTP/3 itself we need a `curl` built with it, and the
one of your machine will most probably not do it (`curl --http3` says `the
installed libcurl version does not support this`), so we will use one from a
container.

#### A client that speaks HTTP/3

Let's add a `client` service into the `compose.yml`, with the
[`curl-http3`](https://github.com/macbre/docker-curl-http3) image, a `curl`
built with HTTP/3 (and a pinned version, as always):

```yaml
services:
  app:
    build: .

  caddy:
    image: caddy:2.11.9-alpine
    ports:
      - "8443:443/tcp"
      - "8443:443/udp"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - ./certs:/certs:ro
    depends_on:
      - app

  client:
    image: ghcr.io/macbre/curl-http3:8.17.0
    # same network as caddy, so "localhost" is the server for this container
    network_mode: service:caddy
    user: root
    cap_add:
      - NET_ADMIN
    volumes:
      - ./certs:/certs:ro
    command: sleep infinity
```

We've defined here:

- `network_mode: service:caddy`, the client uses the very same network as Caddy,
  they share the same `localhost`, so `https://localhost` is Caddy for it.
- `cap_add: NET_ADMIN`, the client is allowed to change the network settings of
  this shared network, we will need it to add latency and loss, without `sudo`
  on your machine, everything stays into the container.
- `user: root`, the image runs as a simple user otherwise, and we will install
  a tool into it.

Let's start the client:

```shell
docker compose up -d
```

Now the three versions of HTTP, on the same URL, with the `curl` of the
container. We use `-I` to see the first line of the answer:

```shell
for v in --http1.1 --http2 --http3; do
    docker compose exec client curl -sI $v --cacert /certs/localhost.crt https://localhost/users/1 | head -1
done
```

```txt
HTTP/1.1 200 OK
HTTP/2 200 
HTTP/3 200 
```

We have our HTTP/3 (QUIC) server, with the real answer:

```shell
docker compose exec client curl -s --http3-only --cacert /certs/localhost.crt https://localhost/users/1
```

```txt
{"id":1,"name":"User number 1","email":"user1@etna.example","age":19,"active":false}
```

>[!NOTE]
>`--http3` tries HTTP/3 and goes back to the older ones if it fails, whereas
>`--http3-only` fails if the server doesn't speak it, it's the one to use to be
>sure of what we measure.

#### Measure the setup

`curl` can print what happened with the option `-w`. Let's ask the time of the
connection (`time_connect`), the time when the encryption is ready
(`time_appconnect`) and the total, for each version:

```shell
for v in --http1.1 --http2 --http3-only; do
    docker compose exec client curl -s -o /dev/null -w '%{http_version} connect %{time_connect} tls %{time_appconnect} total %{time_total}\n' $v --cacert /certs/localhost.crt https://localhost/users/1
done
```

```txt
1.1 connect 0.000123 tls 0.001887 total 0.002924
2 connect 0.000111 tls 0.001901 total 0.003005
3 connect 0.006069 tls 0.006069 total 0.007669
```

Everything is in a few milliseconds, because the server is on the same machine,
and the round trips cost nothing. So let's make them cost: we install `tc`
(the Linux traffic control, the `netem` part of it simulates a network) into
the container:

```shell
docker compose exec client apk add iproute2 ethtool
```

>[!WARNING]
>The loopback (`localhost`) is a cheat: it sends giant packets of 64 KB, and
>the network card is supposed to cut them (the "offload"), but there is no
>card here. For TCP, a lost "packet" would then be 40 real ones, and the
>comparison with QUIC (that sends small packets) would not be fair. So we set
>the size of a normal network and we turn the offload off, we are not going to
>explain every option:
>
>```shell
>docker compose exec client ip link set lo mtu 1500
>docker compose exec client ethtool -K lo gso off tso off gro off tx-udp-segmentation off
>```

Now the latency: `delay 25ms` is added to every packet in each direction, so
every round trip costs 50 ms (`limit` is the size of the queue, big enough to
not drop anything by itself):

```shell
docker compose exec client tc qdisc add dev lo root netem delay 25ms limit 100000
```

```shell
docker compose exec client tc qdisc show dev lo
```

```txt
qdisc netem 8002: root refcnt 2 limit 100000 delay 25ms seed 13514745166776236825
```

Let's run the same loop again:

```shell
for v in --http1.1 --http2 --http3-only; do
    docker compose exec client curl -s -o /dev/null -w '%{http_version} connect %{time_connect} tls %{time_appconnect} total %{time_total}\n' $v --cacert /certs/localhost.crt https://localhost/users/1
done
```

```txt
1.1 connect 0.050256 tls 0.103892 total 0.157049
2 connect 0.050189 tls 0.105229 total 0.157780
3 connect 0.056042 tls 0.056042 total 0.108822
```

Here it is, in seconds (about 157, 157 and 109 ms, the same every time we run
it):

- `connect` is the end of the TCP handshake: 50 ms, 1 round trip.
- `tls` is the end of the TLS handshake: 100 ms, 2 round trips with TCP. For
  HTTP/3 it's the same number as `connect`, because QUIC does both together,
  in 1 round trip (the 6 ms more are the cost of the encryption).
- `total` is the answer: 3 round trips for HTTP/1.1 and HTTP/2 (they are the
  same here, the request is a single one), 2 for HTTP/3. We save one round
  trip, so 50 ms, on every new connection.

The higher the latency, the bigger the gain: on a phone with a RTT of 200 ms it
would be 200 ms.

#### Measure many requests

The setup is a clear win. What about many requests at the same time, the
multiplexing and the head-of-line blocking ? Let's write the `bench.sh` file,
it downloads 20 times the same answer (30 KB, the list of `300` users) at the
same time, and it prints the time of the whole batch, for a number of runs
that we choose:

```shell
#!/bin/sh
# bench.sh <http1.1|http2|http3-only> <runs> [parallel]
# Downloads 20 times the same 30 KB answer, `parallel` at a time (20 by default),
# and prints the time of the whole batch for each run: min, median and max.
# The clock is /proc/uptime, the `date` of busybox has no milliseconds.
for i in $(seq "$2"); do
    start=$(cut -d ' ' -f 1 /proc/uptime)
    curl -s --parallel --parallel-max "${3:-20}" --"$1" --cacert /certs/localhost.crt \
        -o /dev/null "https://localhost/users?count=300&n=[1-20]"
    echo "$start $(cut -d ' ' -f 1 /proc/uptime)" | awk '{ printf "%d\n", ($2 - $1) * 1000 }'
done | sort -n | awk '{ t[NR] = $1 } END { print "min", t[1], "ms, median", t[int((NR + 1) / 2)], "ms, max", t[NR], "ms" }'
```

The `[1-20]` of the URL is a `curl` trick, it makes 20 requests (the `n` is
only a number that changes), and `--parallel` sends them together. With
HTTP/1.1 `curl` opens one connection by request, with HTTP/2 and HTTP/3 it
sends the 20 on a single connection, as multiplexed streams.

The container has to get it, then we run each version 10 times and keep the
minimum, the median and the maximum, first with no loss:

```shell
docker compose cp bench.sh client:/bench.sh
for v in http1.1 http2 http3-only; do
    docker compose exec client sh /bench.sh $v 10
done
```

```txt
min 209 ms, median 209 ms, max 220 ms
min 409 ms, median 410 ms, max 459 ms
min 299 ms, median 309 ms, max 310 ms
```

Surprise: HTTP/1.1 is the fastest, 209 ms, then HTTP/3 with 309 ms and HTTP/2
with 410 ms. HTTP/1.1 opens 20 connections at the same time, each of them pays
its 3 round trips, but they all do it together, and nothing is limited here.
HTTP/2 and HTTP/3 have one single connection that has to carry 600 KB and that
starts slowly. Between them, HTTP/3 is 100 ms ahead of HTTP/2, and the round
trip saved at the setup is 50 ms of it.

Now the packet loss, `loss 3%` throws away 3 packets out of a hundred, in both
directions, it's a very bad network:

```shell
docker compose exec client tc qdisc change dev lo root netem delay 25ms loss 3% limit 100000
for v in http1.1 http2 http3-only; do
    docker compose exec client sh /bench.sh $v 10
done
```

```txt
min 559 ms, median 770 ms, max 3500 ms
min 409 ms, median 1169 ms, max 2690 ms
min 500 ms, median 1049 ms, max 1760 ms
```

Look at the medians first: they change a lot from one run of the command to
the next, and the order of HTTP/2 and HTTP/3 can swap, so we can't say who
wins. What comes back every time is the worst run: it's lower with HTTP/3,
1760 ms against 2690 ms for HTTP/2 here. That's the head-of-line blocking: on
one TCP connection a lost packet freezes the 20 streams, on QUIC it freezes
only its own, so the worst case is smaller. Try with 50 runs if you want a
steadier median. And HTTP/1.1 is the best or close to it: with 20
connections, a lost packet only hurts one of them.

So what do we keep from it ? The saved round trip of the setup is real, clear,
and the same every time (50 ms here, it grows with the latency). The
head-of-line blocking of HTTP/2 over TCP only shows on a very bad network, and
HTTP/3 does not clearly beat 20 connections of HTTP/1.1: its interest is the same
independence with a single connection, one handshake instead of 20.

Let's stop the containers:

```shell
docker compose down
```
