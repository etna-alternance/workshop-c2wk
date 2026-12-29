# Cheat sheet for Micro-services

## Micro-services

### Preamble

A micro-service architecture is a way of building an application as a set of
small services, each one running in its own process, doing one job, and talking
to the others over the network. Each service can be written, deployed, scaled
and broken independently of the others.

The rule that makes it work is that every service owns its data: nobody else
reads or writes its database, the others have to ask the service through its
API. That's what separates micro-services from a big application cut in pieces
that still share one database.

Why split an application ? In one big application everything is deployed
together, so a bug in the payment can take the whole shop down, and to handle
more visitors on the cart you have to copy the entire application. With
micro-services, one service can be down while the others keep answering, and
only the busy one is copied. The price is that every call between services is
now a network call that can fail, and that a part of the code you used to call
as a function becomes an HTTP request. For a small application or a small team,
one application is simpler, and it's how most of them start.

In this workshop we will build a tiny shop split into 3 micro-services with
`Node.JS`, `users`, `cart` and `payment`, each one with its own
[PostgreSQL](https://www.postgresql.org/) database, everything in Docker
Compose, and [Traefik](https://traefik.io/traefik/) as the single entry point in
front of them.

### Workshop

#### Traefik, the single entry point

Let's look into the
[Docker quick start of Traefik](https://doc.traefik.io/traefik/getting-started/docker/),
it gives a compose file, so let's create our `compose.yml` with it:

> This configuration:
> - Exposes ports 80 and 8080.
> - Enables the Docker provider
> - Configures the dashboard with basic settings. Port 8080 serves the dashboard because we enabled --api.insecure=true (development use only)
> - Mounts the Docker socket for container discovery
>
> https://doc.traefik.io/traefik/getting-started/docker/#using-docker-compose

```yaml
services:
  traefik:
    image: traefik:v3.8
    command:
      - "--api.insecure=true"
      - "--providers.docker=true"
      - "--providers.docker.exposedbydefault=false"
      - "--entrypoints.web.address=:80"
    ports:
      - "80:80"
      - "127.0.0.1:8080:8080"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
```

We use `--providers.docker=true` so Traefik watches Docker through its socket,
every container that starts or stops is added or removed from its routes,
without any restart. With `--providers.docker.exposedbydefault=false`, only the
containers that ask for it are exposed, otherwise Traefik creates a route for
every container it sees, even our databases. Then
`--entrypoints.web.address=:80` is an entry point named `web` listening on the
port `80`, that's the door of our shop, and
`--api.insecure=true` gives the dashboard on the port `8080`, that we open only
for our machine with `127.0.0.1`.

>[!WARNING]
>An open dashboard and the Docker socket given to a container,
>**ONLY IN LOCAL STATE**.

>[!WARNING]
>The ports `80` and `8080` must be free on your machine. If something already
>answers on `80` (a local k3s has its own Traefik), change the left part of
>`"80:80"`, for example `"8000:80"`, and add the port to each URL of this
>workshop.

Now you can launch your Traefik !

```shell
docker compose up -d
```

The doc says the dashboard is at `http://localhost:8080/dashboard/`, we will
look at it when we have a service to route. Let's create our first one.

#### Define the users micro-service

It's the same shape as the micro-service of the Kubernetes workshop, one
`server.js` and one `Dockerfile`, but this time with a database. Let's create a
`users` folder and initialize the Node.JS project into it, with
[Express](https://expressjs.com/) and the PostgreSQL client
[node-postgres](https://node-postgres.com/):

```shell
mkdir users
cd users
npm init -y
npm pkg set type=module
npm i express pg
cd ..
```

>[!WARNING]
>`npm init -y` takes the name of the folder as the name of the package, so
>each service folder must have a plain name (no `+`, no space).

Then a `server.js` file, a user is just a `name`, we can create one or get one:

```js
// users/server.js
import express from 'express'
import pg from 'pg'

const app = express()
const port = process.env.PORT || 8080
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })

await db.query('CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY, name TEXT NOT NULL)')
// the first user, only if the table is empty
await db.query("INSERT INTO users (name) SELECT 'alice' WHERE NOT EXISTS (SELECT 1 FROM users)")

app.use(express.json())

app.post('/users', async (req, res) => {
    if (!req.body?.name) return res.sendStatus(400)

    const { rows } = await db.query('INSERT INTO users (name) VALUES ($1) RETURNING *', [req.body.name])
    return res.status(201).json(rows[0])
})

app.get('/users/:id', async (req, res) => {
    const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [req.params.id])
    if (rows.length === 0) return res.sendStatus(404)

    return res.status(200).json(rows[0])
})

app.listen(port, () => {
    console.log('users started on port', port)
})
```

We've defined here a `Pool`, the connections to the database, its address comes
from the environment variable `DATABASE_URL`. The service creates its own table
and its first user (`alice`) when it starts, so there is no SQL file to run by
hand.

>[!NOTE]
>All the routes begin with `/users`: Traefik will send the request untouched to
>the service, and the service doesn't need to know that a proxy is in front of
>it.

The `Dockerfile` is exactly the one of the Kubernetes workshop:

```dockerfile
# users/Dockerfile
FROM node:26-alpine

WORKDIR /app

COPY package.json .

RUN npm i

COPY server.js .

EXPOSE 8080

CMD ["node", "server.js"]
```

#### Add the users micro-service to the compose file

Now the `compose.yml` grows, 2 new services under `traefik`: `users-db`, a
PostgreSQL only for the users, and `users`, our code. Credentials are always
`etna-admin` / `etna-password`:

```yaml
  users-db:
    image: postgres:18-alpine
    environment:
      POSTGRES_USER: etna-admin
      POSTGRES_PASSWORD: etna-password
      POSTGRES_DB: users
    volumes:
      - users-data:/var/lib/postgresql
    healthcheck:
      test: ["CMD", "pg_isready", "-U", "etna-admin", "-d", "users"]
      interval: 2s
      retries: 15

  users:
    build: ./users
    environment:
      DATABASE_URL: postgres://etna-admin:etna-password@users-db:5432/users
    depends_on:
      users-db:
        condition: service_healthy
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.users.rule=PathPrefix(`/users`)"
```

and at the end of the file the volumes:

```yaml
volumes:
  users-data:
```

Let's go through what is new. With `traefik.enable=true` our container asks to
be exposed, and the `rule` label says which requests it wants: the ones with a
path that begins with `/users`. This is the whole routing configuration,
written next to the service it routes. We don't write the port of `users`,
Traefik takes the one declared by `EXPOSE 8080` in the `Dockerfile`, and the
service has no `ports:` either, the only way in is Traefik.

`users-data` is a named volume for the data of this database, it's not shared
with anything. The `healthcheck` runs `pg_isready`, that answers when
PostgreSQL accepts connections, and `depends_on` with `service_healthy` makes
`users` wait for it, otherwise the service would crash at start on its
`CREATE TABLE`.

>[!NOTE]
>With PostgreSQL 18 the volume is mounted on `/var/lib/postgresql`, not on
>`/var/lib/postgresql/data` as before.

Let's launch it:

```shell
docker compose up -d --build
```

And ask for our first user, through Traefik, then for one that doesn't exist:

```shell
curl -w "\n" http://localhost/users/1
curl -i http://localhost/users/99
```

```txt
{"id":1,"name":"alice"}
HTTP/1.1 404 Not Found
```

If you open the dashboard, the `HTTP Routers` page lists the router
`users@docker`, with the rule ``PathPrefix(`/users`)``.

#### Define the cart micro-service

The same thing for the `cart`, a folder, a project, a `Dockerfile` that is a
copy of the other one:

```shell
mkdir cart
cd cart
npm init -y
npm pkg set type=module
npm i express pg
cd ..
cp users/Dockerfile cart/Dockerfile
```

The cart stores items for a user, and here comes the interesting part. Before
adding an item, the cart must know if the user exists, but the users are in
the database of `users`, not ours:

```js
// cart/server.js
import express from 'express'
import pg from 'pg'

const app = express()
const port = process.env.PORT || 8080
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })

await db.query('CREATE TABLE IF NOT EXISTS items (id SERIAL PRIMARY KEY, user_id INT NOT NULL, name TEXT NOT NULL, price NUMERIC NOT NULL)')

app.use(express.json())

app.post('/cart/:userId/items', async (req, res) => {
    if (!req.body?.name || !req.body?.price) return res.sendStatus(400)

    // the cart never reads the users database, it asks the users service
    const user = await fetch(`http://users:8080/users/${req.params.userId}`).catch(() => null)
    if (!user) return res.status(502).json({ error: 'users is not reachable' })
    if (user.status === 404) return res.status(404).json({ error: 'unknown user' })

    const { rows } = await db.query(
        'INSERT INTO items (user_id, name, price) VALUES ($1, $2, $3) RETURNING id, name, price::float',
        [req.params.userId, req.body.name, req.body.price])
    return res.status(201).json(rows[0])
})

app.get('/cart/:userId', async (req, res) => {
    const { rows } = await db.query('SELECT id, name, price::float FROM items WHERE user_id = $1 ORDER BY id', [req.params.userId])
    const total = rows.reduce((sum, item) => sum + item.price, 0)

    return res.status(200).json({ items: rows, total })
})

app.delete('/cart/:userId', async (req, res) => {
    await db.query('DELETE FROM items WHERE user_id = $1', [req.params.userId])
    return res.sendStatus(204)
})

app.listen(port, () => {
    console.log('cart started on port', port)
})
```

The line `fetch('http://users:8080/users/...')` is the whole idea: `users` is
the name of the service in the `compose.yml`, Docker Compose gives it as a host
name on the network shared by all the services, and `8080` is the port of the
container, not one of the host. The call goes directly from container to
container, Traefik isn't in the middle.

>[!NOTE]
>Why does the cart ask the `users` service and never connect to `users-db`
>itself ? Because the day `users` changes its table (a column renamed, another
>database, whatever), the cart would break without anyone knowing. The API of a
>service is its contract, its database is private, that's why each one has its
>own and none of them publishes a port.

The total is computed with `reduce` into the cart, the database only stores
the lines. Note also the `502` if `users` doesn't answer, we will see the same
thing with `payment`.

Then the compose file, one more database and one more service, same pattern,
under `users`:

```yaml
  cart-db:
    image: postgres:18-alpine
    environment:
      POSTGRES_USER: etna-admin
      POSTGRES_PASSWORD: etna-password
      POSTGRES_DB: cart
    volumes:
      - cart-data:/var/lib/postgresql
    healthcheck:
      test: ["CMD", "pg_isready", "-U", "etna-admin", "-d", "cart"]
      interval: 2s
      retries: 15

  cart:
    build: ./cart
    environment:
      DATABASE_URL: postgres://etna-admin:etna-password@cart-db:5432/cart
    depends_on:
      cart-db:
        condition: service_healthy
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.cart.rule=PathPrefix(`/cart`)"
```

And a `cart-data:` line under `volumes:`.

```shell
docker compose up -d --build
```

Let's fill the cart of alice, and try with a user that doesn't exist:

```shell
curl -X POST http://localhost/cart/1/items -H 'content-type: application/json' -d '{"name":"book","price":12.5}'
curl -X POST http://localhost/cart/1/items -H 'content-type: application/json' -d '{"name":"pen","price":2}'
curl -X POST http://localhost/cart/99/items -H 'content-type: application/json' -d '{"name":"pen","price":2}'
curl http://localhost/cart/1
```

```json
{"id":1,"name":"book","price":12.5}
{"id":2,"name":"pen","price":2}
{"error":"unknown user"}
{"items":[{"id":1,"name":"book","price":12.5},{"id":2,"name":"pen","price":2}],"total":14.5}
```

#### Define the payment micro-service

And the last one, `payment`, same commands:

```shell
mkdir payment
cd payment
npm init -y
npm pkg set type=module
npm i express pg
cd ..
cp users/Dockerfile payment/Dockerfile
```

To pay, it reads the cart of the user from the `cart` service, stores an order
with the total, and asks the cart to empty itself. The payment is fake, we
only keep the order:

```js
// payment/server.js
import express from 'express'
import pg from 'pg'

const app = express()
const port = process.env.PORT || 8080
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })

await db.query('CREATE TABLE IF NOT EXISTS orders (id SERIAL PRIMARY KEY, user_id INT NOT NULL, total NUMERIC NOT NULL, paid_at TIMESTAMPTZ DEFAULT now())')

app.use(express.json())

app.post('/payment/:userId', async (req, res) => {
    const url = `http://cart:8080/cart/${req.params.userId}`

    const cart = await fetch(url).catch(() => null)
    if (!cart) return res.status(502).json({ error: 'cart is not reachable' })

    const { total } = await cart.json()
    if (total === 0) return res.status(400).json({ error: 'empty cart' })

    // the payment is fake: we only store the order, then empty the cart
    const { rows } = await db.query('INSERT INTO orders (user_id, total) VALUES ($1, $2) RETURNING id, user_id, total::float', [req.params.userId, total])
    await fetch(url, { method: 'DELETE' })

    return res.status(201).json(rows[0])
})

app.get('/payment/:userId', async (req, res) => {
    const { rows } = await db.query('SELECT id, total::float, paid_at FROM orders WHERE user_id = $1 ORDER BY id', [req.params.userId])
    return res.status(200).json(rows)
})

app.listen(port, () => {
    console.log('payment started on port', port)
})
```

Same idea as before, `payment` never touches `cart-db`, it only calls
`http://cart:8080`. And the order lives into `payment-db`, the only one who
knows about it.

Same for the compose file, under `cart` (and a `payment-data:` line under
`volumes:`):

```yaml
  payment-db:
    image: postgres:18-alpine
    environment:
      POSTGRES_USER: etna-admin
      POSTGRES_PASSWORD: etna-password
      POSTGRES_DB: payment
    volumes:
      - payment-data:/var/lib/postgresql
    healthcheck:
      test: ["CMD", "pg_isready", "-U", "etna-admin", "-d", "payment"]
      interval: 2s
      retries: 15

  payment:
    build: ./payment
    environment:
      DATABASE_URL: postgres://etna-admin:etna-password@payment-db:5432/payment
    depends_on:
      payment-db:
        condition: service_healthy
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.payment.rule=PathPrefix(`/payment`)"
```

```shell
docker compose up -d --build
```

Let's pay the cart of alice, then look at it again, and pay twice:

```shell
curl -X POST http://localhost/payment/1
curl http://localhost/cart/1
curl http://localhost/payment/1
curl -X POST http://localhost/payment/1
```

```json
{"id":1,"user_id":1,"total":14.5}
{"items":[],"total":0}
[{"id":1,"total":14.5,"paid_at":"2026-12-09T15:58:09.222Z"}]
{"error":"empty cart"}
```

Our little shop works, the cart is empty, and the order is stored. If you open
the dashboard, the `HTTP Routers` page lists our 3 routers `users@docker`,
`cart@docker` and `payment@docker`, next to 2 internal ones of Traefik.

#### Stop a micro-service

This is the benefit of splitting an application: one part can be down and the
rest keeps going. Let's put an item into the cart again, and stop `payment`:

```shell
curl -X POST http://localhost/cart/1/items -H 'content-type: application/json' -d '{"name":"lamp","price":30}'
docker compose stop payment
```

The shop still lists the cart:

```shell
curl http://localhost/cart/1
```

```json
{"items":[{"id":3,"name":"lamp","price":30}],"total":30}
```

But paying doesn't work (wait about 10 seconds after the stop before trying):

```shell
curl -i -X POST http://localhost/payment/1
```

```txt
HTTP/1.1 404 Not Found
Content-Type: text/plain; charset=utf-8
X-Content-Type-Options: nosniff
Date: Wed, 09 Dec 2026 15:59:37 GMT
Content-Length: 19

404 page not found
```

It's Traefik who answers: the container is stopped, so the router `payment`
is gone from its configuration, and nobody knows `/payment` anymore.

>[!NOTE]
>If you try during the first seconds after the stop, Traefik may still know
>the container and the request waits 30 seconds to end with
>`504 Gateway Timeout`. We will not overexplain it, in real life you would
>add a timeout and a health check on each service.

The other way around is cleaner, the service that is up tells what is down.
Let's stop `cart` and start `payment` again, with 3 seconds of wait before
the `curl`, the time for Traefik to find `payment` again:

```shell
docker compose stop cart
docker compose start payment
sleep 3
curl -i -X POST http://localhost/payment/1
```

```txt
HTTP/1.1 502 Bad Gateway
Content-Length: 33
Content-Type: application/json; charset=utf-8
...

{"error":"cart is not reachable"}
```

That's the `catch(() => null)` of our `server.js`, the answer comes from
`payment` itself, no order is created and the user can retry later. Now start
everything again and pay the cart for real:

```shell
docker compose start cart
sleep 3
curl -X POST http://localhost/payment/1
```

```json
{"id":2,"user_id":1,"total":30}
```

>[!TIP]
>After each `docker compose start`, wait 2 or 3 seconds before the `curl`, the
>services need that time to connect to their database.

#### Scale a micro-service

Because every service is one container without published port, we can run 2
copies of the cart with one option, Traefik will find them thanks to the labels
and share the requests between them:

```shell
docker compose up -d --scale cart=2
```

```shell
docker compose ps cart
```

```txt
NAME                   IMAGE                COMMAND                  SERVICE   CREATED          STATUS         PORTS
cheat_project-cart-1   cheat_project-cart   "docker-entrypoint.s…"   cart      58 seconds ago   Up 6 seconds   8080/tcp
cheat_project-cart-2   cheat_project-cart   "docker-entrypoint.s…"   cart      4 seconds ago    Up 3 seconds   8080/tcp
```

The start of the names is the name of your folder (here `cheat_project`).

Open the `HTTP Services` page into the dashboard, the service of the cart shows
now `2` into the `Servers` column, one address for each copy, and Traefik
alternates between them for each request (round robin). Our `cart` has no
state, everything is in its database, that's what makes this possible.

And you can stop all of it, with its volumes:

```shell
docker compose down -v
```
