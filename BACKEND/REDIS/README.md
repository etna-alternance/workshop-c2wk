# Cheat sheet for Redis

## Redis

### Preamble

Redis (Remote Dictionary Server) is an in-memory key-value database: you put a
value under a name (the key), and you ask it back with the same name.

Because it holds all the data into the memory, the reads and the writes are
really fast, that's why we mostly put it in front of something slow.

Why do we need it ? A database reads from the disk, runs a query, and does it
again for each user even when the answer is the same for everybody (a list of
products, a homepage...). With a cache, the first call asks the database and
keeps the answer into Redis, the next ones just read it.

And why not simply a variable into our code ? Because it's lost at each restart,
and if we launch several copies of the API to handle more users, each copy has
its own one. Redis is one cache, shared by all of them. The price is one more
service to run, and a cache that can give an old answer if we forget to empty it,
we will see it too. If your query is already fast, you don't need it.

In this workshop we will launch a Redis with Docker, play with the keys by
hand, then put it in front of a slow `Node.JS` API to cache its answer during
`10` seconds.

### Workshop

Let's look into the [Docker Hub page of Redis](https://hub.docker.com/_/redis)
and let's find the command, if you look to the "How to use this image" part you
can see:

```shell
docker run --name some-redis -d redis
```

It works, tho we don't want to remember this command and the port is not
reachable from our machine, so let's write the same thing into a `compose.yml`
file:

```yaml
services:
  redis:
    image: redis:8-alpine
    ports:
      - "127.0.0.1:6379:6379"
```

We've defined here a `redis` service, using the version `8` of the image, and
we open the `6379` port which is the default one of Redis. There is no password,
so `127.0.0.1` is important: only our machine can open it, not the whole
network. Now you can launch your Redis !

```shell
docker compose up -d
```

>[!NOTE]
>In 2024 Redis left its open source license, and the community forked it into
>[Valkey](https://valkey.io/). Since the version `8` Redis has an open source
>license again (AGPLv3), tho Valkey is still there. If you want it, replace the
>image by `valkey/valkey:9-alpine`: same commands, same port, same clients.

#### Play with the keys

Redis comes with its own client, `redis-cli`, it's already into the container
so let's open it:

```shell
docker compose exec redis redis-cli
```

Everything into Redis is a key with a value, let's learn the basic commands:

```txt
127.0.0.1:6379> SET name jean
OK
127.0.0.1:6379> GET name
"jean"
127.0.0.1:6379> GET age
(nil)
127.0.0.1:6379> SET counter 0
OK
127.0.0.1:6379> INCR counter
(integer) 1
127.0.0.1:6379> KEYS *
1) "name"
2) "counter"
127.0.0.1:6379> DEL name
(integer) 1
```

- `SET name jean`, put the value `jean` into the key `name`.
- `GET name`, read the value of the key, you have `(nil)` if the key doesn't
  exist.
- `INCR counter`, add 1 to a number.
- `KEYS *`, list all the keys (in no special order, yours can be different).
- `DEL name`, remove the key.

>[!NOTE]
>There is no table, no column and no type to declare like in SQL, you choose a
>name for the key and you put what you want into it.
>
>You can find whatever command you want here: https://redis.io/docs/latest/commands/

#### Keys that expire

The interesting part is that a key can remove itself after a delay, let's put
a key that lives `10` seconds using the `EX` option:

```txt
127.0.0.1:6379> SET token abc EX 10
OK
127.0.0.1:6379> TTL token
(integer) 6
127.0.0.1:6379> GET token
(nil)
```

The `TTL` command (Time To Live) tells how many seconds are left (here we typed
it 4 seconds after the `SET`, and we waited until the 10 seconds were over
before the `GET`), and when it's finished the key is gone, we have nothing to
clean ourselves. Keep this in
mind, it's what we're going to use for the cache.

You can leave the client with `exit`.

#### Define a slow API

Now we need something slow to put Redis in front of. Initialize the Node.JS
project and install [Express](https://expressjs.com/):

```shell
npm init -y
npm pkg set type=module
npm i express
```

At the top of the project let's create a `server.js` file:

```js
// server.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

const users = [
    { name: 'jean', age: 25 },
    { name: 'marc', age: 23 },
]

// simulate a slow database, each call takes 3 seconds
const getUsers = async () => {
    await new Promise((resolve) => setTimeout(resolve, 3000))

    return users
}

app.get('/users', async (req, res) => {
    const result = await getUsers()

    return res.status(200).json(result)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

We've defined here a `GET /users` route that reads the users from `getUsers`,
this function is our fake database, a really slow one, it waits `3` seconds
before answering. Launch it:

```shell
node server.js
```

And from another terminal let's call it with `time` to see how long it takes:

```shell
time curl http://localhost:8080/users
```

```txt
[{"name":"jean","age":25},{"name":"marc","age":23}]
real	0m3.016s
```

3 seconds, and it's the same every time you call it, even if the answer never
changes.

#### Connect the API to Redis

Let's look into the [Redis documentation for Node.JS](https://redis.io/docs/latest/develop/clients/nodejs/),
at the top of the page you can see the package to install:

```shell
npm install redis
```

Then we can create the client and connect it, into the `server.js`, just after
the `app.use(express.json())` line (with the `import` at the top of the file):

```js
import redis from 'redis'

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379'

const clientRedis = redis.createClient({
    url: REDIS_URL,
})

await clientRedis.connect()
```

The url is always `redis://` followed by the host and the port, here the port
that we've opened into the `compose.yml`.

The client has one function for each command that we used by hand:
`clientRedis.get`, `clientRedis.set`, `clientRedis.del`...

#### Cache the answer

With this in mind, let's cache the users. The idea is pretty straight forward:

- we look into Redis if the answer is already here,
- if yes we send it directly,
- if not we ask the slow database, and we put the answer into Redis for the
  next call.

Here is the whole `server.js`:

```js
// server.js
import express from 'express'
import redis from 'redis'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379'

const clientRedis = redis.createClient({
    url: REDIS_URL,
})

await clientRedis.connect()

const users = [
    { name: 'jean', age: 25 },
    { name: 'marc', age: 23 },
]

// simulate a slow database, each call takes 3 seconds
const getUsers = async () => {
    await new Promise((resolve) => setTimeout(resolve, 3000))

    return users
}

app.get('/users', async (req, res) => {
    const cached = await clientRedis.get('users')
    if (cached !== null) {
        return res.status(200).json(JSON.parse(cached))
    }

    const result = await getUsers()

    await clientRedis.set('users', JSON.stringify(result), { EX: 10 })

    return res.status(200).json(result)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Let's decrypt the route:

```js
    const cached = await clientRedis.get('users')
    if (cached !== null) {
        return res.status(200).json(JSON.parse(cached))
    }
```

Those lines are reading the `users` key, if it exists we answer with it and
the slow database is never called.

```js
    await clientRedis.set('users', JSON.stringify(result), { EX: 10 })
```

This line is the same as our `SET token abc EX 10`, we put the answer into the
`users` key for `10` seconds.

>[!NOTE]
>A value into Redis is a string, that's why we use `JSON.stringify` to put our
>array into it, and `JSON.parse` to read it back.

Relaunch the API (`CTRL+C` then `node server.js`) and call it two times:

```shell
time curl http://localhost:8080/users
```

```txt
[{"name":"jean","age":25},{"name":"marc","age":23}]
real	0m3.018s
```

```txt
[{"name":"jean","age":25},{"name":"marc","age":23}]
real	0m0.008s
```

The first call is a cache miss (nothing into Redis, so it asks the slow
database, `3` seconds), the second one is a cache hit (the answer is already
into Redis) and it takes only a few milliseconds, that's the whole
benefit of Redis: `3` seconds against `8` milliseconds for the same answer.
Wait `10` seconds and it will be slow again, the key is gone.

#### Empty the cache

A cache is fast, tho it can lie. Let's add a `POST /users` route to create a
user, into the `server.js` before the `app.listen`:

```js
app.post('/users', async (req, res) => {
    if (!req.body?.name)
        return res.sendStatus(400)

    users.push({ name: req.body.name, age: req.body?.age || 0 })

    return res.sendStatus(201)
})
```

Relaunch the API, fill the cache, create a user and read the users again:

```shell
curl http://localhost:8080/users
curl -X POST http://localhost:8080/users -H "Content-Type: application/json" -d '{"name": "augustin", "age": 31}'
curl http://localhost:8080/users
```

```txt
[{"name":"jean","age":25},{"name":"marc","age":23}]
Created
[{"name":"jean","age":25},{"name":"marc","age":23}]
```

Our `augustin` is not here ! He is into the database, but the API is still
answering with the old list that is into Redis, and it will do it until the
key expires.

So when the data changes we have to remove the key ourselves, with the `DEL`
command, let's add it into the route:

```js
app.post('/users', async (req, res) => {
    if (!req.body?.name)
        return res.sendStatus(400)

    users.push({ name: req.body.name, age: req.body?.age || 0 })

    await clientRedis.del('users')

    return res.sendStatus(201)
})
```

With this configuration the next `GET /users` will not find the key, so it
will ask the database and fill the cache with the new list.

>[!WARNING]
>This step is super important, each time you cache something you have to know
>when it becomes false. A cache that is never emptied gives old data to your
>users and you will search the bug into the wrong place.

And now, relaunch the API and just launch the same 3 `curl` !

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
