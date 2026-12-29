# Cheat sheet for Prisma

## Prisma

### Preamble

Prisma is an open source ORM (Object-Relational Mapping) for Node.JS and
TypeScript: you describe your data into a schema file, it creates the tables
into the database for you and gives you a client to read and write them with
JavaScript functions.

An ORM sits between your code and your database, a row of a table becomes an
object, and `SELECT * FROM "User"` becomes `prisma.user.findMany()`.

So why not write the SQL by hand ? Because with an ORM the database is
described at one place, the schema, and everything comes from it: the tables
are created and modified by migrations that keep the history, and every value
is checked against the schema before reaching the database. The price is one
more layer between you and your database, so at the end we will look at the
SQL that it sends. And for a big report with a lot of tables, writing the SQL
yourself is often easier.

In this workshop we will launch a PostgreSQL with Docker, describe a `User`
model with Prisma, create its table with a migration, then write the 5 routes
of a CRUD (Create, Read, Update, Delete) into a `Node.JS` API without writing a
single line of SQL.

### Workshop

Our API needs a database first, so let's look into the
[Docker Hub page of Postgres](https://hub.docker.com/_/postgres), in the "How
to use this image" part you can find this `compose.yaml`:

```yaml
# Use postgres/example user/password credentials

services:

  db:
    image: postgres
    restart: always
    # set shared memory limit when using docker compose
    shm_size: 128mb
    # or set shared memory limit when deploy via swarm stack
    #volumes:
    #  - type: tmpfs
    #    target: /dev/shm
    #    tmpfs:
    #      size: 134217728 # 128*2^20 bytes = 128Mb
    environment:
      POSTGRES_PASSWORD: example

  adminer:
    image: adminer
    restart: always
    ports:
      - 8080:8080
```

Let's remove the comments and un-used parts (`adminer` is a web interface for
the database, we don't need it here):

```yaml
services:
  db:
    image: postgres
    environment:
      POSTGRES_PASSWORD: example
```

Much more simple to read. Now let's bend it to our need: we pin the version
`18` of the image, we put our own user, we open the port to reach the database
from our machine, and we add a volume to keep the data. Into a `compose.yml`
file:

```yaml
services:
  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_USER: etna-admin
      POSTGRES_PASSWORD: etna-password
    ports:
      - "127.0.0.1:5432:5432"
    volumes:
      - db-data:/var/lib/postgresql

volumes:
  db-data:
```

- `POSTGRES_USER` and `POSTGRES_PASSWORD`, the admin account created at the
  first launch.
- `5432`, the default port of PostgreSQL, Prisma will connect itself on it
  from our machine. With `127.0.0.1` only our machine can open it, not the whole
  network.
- `db-data`, a named volume, Docker keeps it for us even if the container is
  removed. Keep in mind that since the version `18` the image wants it on
  `/var/lib/postgresql` and not on `/var/lib/postgresql/data` anymore.

>[!WARNING]
>A password written in clear into a file, **ONLY IN LOCAL STATE**.

Now you can launch your PostgreSQL !

```shell
docker compose up -d
```

#### Install Prisma

Let's look into the [Prisma documentation](https://www.prisma.io/docs) to
find what to install, tho it talks about the version `8`, that came out at the
end of December 2026 and changes the commands. Most of the projects that you
will meet are still on the `7`, and the
[release page](https://www.prisma.io/docs/orm/release-status) says:

> Prisma ORM 7 keeps receiving bug fixes and security updates for 18 months from
> the day release 8.0 was published, until 22 June 2028.

So for this workshop we stay on the `7`, let's go into the
[Prisma 7 quickstart for PostgreSQL](https://www.prisma.io/docs/v7/prisma-orm/quickstart/postgresql),
at the step "2. Install required dependencies" you can see:

>```shell
>npm install prisma@prev @types/pg --save-dev
>npm install @prisma/client@7 @prisma/adapter-pg pg dotenv
>```
>
>https://www.prisma.io/docs/v7/prisma-orm/quickstart/postgresql#2-install-required-dependencies

Let's decrypt the packages:

- `prisma`, the CLI, the commands that we will launch with `npx prisma ...`.
- `@prisma/client`, the library that our API will use to query the database.
- `@prisma/adapter-pg` and `pg`, the driver that really talks to PostgreSQL,
  Prisma goes through it.
- `dotenv`, it reads the `.env` file and puts its values into `process.env`.
- `@types/pg`, the types of `pg` for TypeScript, we write JavaScript so we
  don't need it.

So we keep the same packages without `@types/pg`, and we write `prisma@7`
instead of `prisma@prev` to be sure that the CLI and the client are on the
same version. We also need [Express](https://expressjs.com/) for our API, so
let's initialize the Node.JS project and install everything at once:

```shell
npm init -y
npm pkg set type=module
npm i express
npm i -D prisma@7
npm i @prisma/client@7 @prisma/adapter-pg pg dotenv
```

- `npm init -y` creates the `package.json`.
- `npm pkg set type=module` lets us use `import` into our JavaScript files.
- `express`, the web framework of our API.

>[!WARNING]
>If you just write `npm i prisma` you get the version `8` next to a client in
>`7`, and its `init` command doesn't even do the same thing. There are 2 other
>ways to get it by mistake, don't follow them during the workshop: the box
>`Update available 7.10.1 -> 8.X.X` that the CLI shows you sometimes, and the
>`npm audit fix --force` that `npm` proposes after the install (it found
>vulnerabilities into the packages used by the CLI, not into our API).

You can check that both are on the same version:

```shell
npx prisma --version
```

```txt
prisma               : 7.10.1
@prisma/client       : 7.10.1
...
```

#### Initialize Prisma

The CLI has its own init command, we just tell it that our database is a
PostgreSQL:

```shell
npx prisma init --datasource-provider postgresql --no-skills
```

```txt
Initialized Prisma in your project

  prisma/
    schema.prisma
  prisma7.config.ts
  .env
  .gitignore

Next, choose how you want to set up your database:

CONNECT EXISTING DATABASE:
  1. Configure your DATABASE_URL in prisma7.config.ts
  2. Run prisma db pull to introspect your database.

CREATE NEW DATABASE:
  Local: npx prisma dev (runs Postgres locally in your terminal)
  Cloud: npx create-db (creates a free Prisma Postgres database)

Then, define your models in prisma/schema.prisma and run prisma migrate dev to apply your schema.

Learn more: https://pris.ly/getting-started
```

>[!NOTE]
>Without `--no-skills`, Prisma also installs "skills" for the AI coding agents
>into `.claude/`, `.agents/` and `.windsurf/`, around 80 files that we don't
>need here.

We are into the "CONNECT EXISTING DATABASE" case, our database already exists,
it's the one into Docker. Let's understand the whole structure:

```tree
.
├── compose.yml
├── .env                # the url of our database
├── .gitignore          # already ignores .env and the generated client
├── node_modules
├── package.json
├── package-lock.json
├── prisma
│   └── schema.prisma   # our models, the heart of Prisma
└── prisma7.config.ts   # where the CLI finds the schema, the migrations and the url
```

Here is the `prisma7.config.ts`:

```ts
// This file was generated by Prisma, and assumes you have installed the following:
// npm install --save-dev prisma dotenv
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
```

It's a TypeScript file, but don't panic, only the CLI reads it and we will not
touch it. It loads the `.env` with `dotenv`, then gives the path of the schema,
the folder of the future migrations and the url of the database, here the
`DATABASE_URL` variable.

>[!NOTE]
>The name `prisma7.config.ts` is not a typo:
>
>> Prisma ORM 7.10 and later name this file `prisma7.config.ts` so that it does
>> not clash with the Prisma 8 config format, which only accepts
>> `prisma.config.ts`.
>
>See more here: https://www.prisma.io/docs/v7/prisma-orm/quickstart/postgresql#4-initialize-prisma-orm

Now the `.env`:

```txt
# Environment variables declared in this file are NOT automatically loaded by Prisma.
# Please add `import "dotenv/config";` to your `prisma7.config.ts` file, or use the Prisma CLI with Bun
# to load environment variables from .env files: https://pris.ly/prisma-config-env-vars.

# Prisma supports the native connection string format for PostgreSQL, MySQL, SQLite, SQL Server, MongoDB and CockroachDB.
# See the documentation for all the connection string options: https://pris.ly/d/connection-strings

DATABASE_URL="postgresql://johndoe:randompassword@localhost:5432/mydb?schema=public"
```

Way too much text, let's remove the comments and put our values, the user and
the password of the `compose.yml`, and a database named `workshop`:

```txt
DATABASE_URL="postgresql://etna-admin:etna-password@localhost:5432/workshop"
```

The url is always `postgresql://` followed by `user:password`, then `@` the
host and the port, then `/` the name of the database (the `?schema=public` of
the example is already the default, so we removed it). You can choose another
name for the database, we never created it, Prisma will do it.

#### Define our model

Let's open the `prisma/schema.prisma`:

```prisma
// This is your Prisma schema file,
// learn more about it in the docs: https://pris.ly/d/prisma-schema

// Get a free hosted Postgres database in seconds: `npx create-db`

generator client {
  provider = "prisma-client"
  output   = "../generated/prisma"
}

datasource db {
  provider = "postgresql"
}
```

Let's remove the comments:

```prisma
generator client {
  provider = "prisma-client"
  output   = "../generated/prisma"
}

datasource db {
  provider = "postgresql"
}
```

Much more simple to read, so here the two blocks:

- `generator client`, what Prisma generates from the schema, here the client
  that our API will import, into the `generated/prisma` folder.
- `datasource db`, the kind of database, here `postgresql` (the url is into
  the `prisma7.config.ts`).

Now we can add our `User` model at the end of the file, a model is a table:

```prisma
generator client {
  provider = "prisma-client"
  output   = "../generated/prisma"
}

datasource db {
  provider = "postgresql"
}

model User {
  id   Int    @id @default(autoincrement())
  name String
  age  Int
}
```

Each line is a column: the name, the type, then the attributes that start with
a `@`. So `id` is an `Int`, it's the primary key (`@id`) and if we don't give
it, the database puts the next number by itself (`@default(autoincrement())`).
`name` is a `String` and `age` an `Int`, both are mandatory.

>[!NOTE]
>A type followed by a `?` is optional (`String?` can be `null`), and you can
>find all the types and attributes here:
>https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/models

You can check the syntax using this command:

```shell
npx prisma validate
```

#### Create the table

The model only exists into our file for now, to create the table into the
database we use a migration:

```shell
npx prisma migrate dev --name init
```

```txt
Loaded Prisma config from prisma7.config.ts.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "workshop", schema "public" at "localhost:5432"

PostgreSQL database workshop created at localhost:5432

Applying migration `20261119090706_init`

The following migration(s) have been created and applied from new schema changes:

prisma/migrations/
  └─ 20261119090706_init/
    └─ migration.sql

Your database is now in sync with your schema.
```

Prisma created the `workshop` database, then a `migration.sql` file that it
applied. Let's open it (the folder name starts with the date, yours is
different):

```sql
-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "age" INTEGER NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
```

The interesting part is that it's exactly the SQL that we wrote by hand into
the SQL workshop, Prisma wrote it for us from the model: `Int` became
`INTEGER`, `String` became `TEXT`, and `autoincrement()` became `SERIAL`.

Each time you change the schema you launch `migrate dev` again with a new
name, and Prisma adds a new folder with only the difference. Those files are
the history of your database, keep them into git.

You can check the tables from PostgreSQL point of view:

```shell
docker compose exec db psql -U etna-admin -d workshop -c '\dt'
```

```txt
                  List of tables
 Schema |        Name        | Type  |   Owner
--------+--------------------+-------+------------
 public | User               | table | etna-admin
 public | _prisma_migrations | table | etna-admin
(2 rows)
```

Our `User` table is here, and `_prisma_migrations` is where Prisma remembers
which migrations are already applied.

#### Generate the client

Now let's generate the client, the code that our API will import:

```shell
npx prisma generate
```

```txt
Loaded Prisma config from prisma7.config.ts.

Prisma schema loaded from prisma/schema.prisma.

✔ Generated Prisma Client (7.10.1) to ./generated/prisma in 32ms
```

It created a `generated/prisma` folder at the top of the project, the file
that we will import is `generated/prisma/client.ts`, and as you can see it's
TypeScript, the doc says it clearly:

> The default generator for Prisma Client is `prisma-client`, which outputs
> plain TypeScript code and *requires* a custom `output` path
>
> https://www.prisma.io/docs/orm/v7/prisma-schema/overview/generators

Our API is in JavaScript, and Node.JS can't always read TypeScript by itself
(the `node` of the Ubuntu packages can't). So let's do like the doc and use
[tsx](https://www.npmjs.com/package/tsx), it launches our `server.js` and reads
the `.ts` files that it imports:

```shell
npm i -D tsx
```

>[!NOTE]
>The `generated` folder is into the `.gitignore`, it's not our code, anyone
>can rebuild it with `npx prisma generate`. Same thing after each migration:
>the schema changed, so generate the client again.

#### Connect the API to the database

At the top of the project let's create a `server.js` file:

```js
// server.js
import 'dotenv/config'
import express from 'express'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter })

if (await prisma.user.count() === 0) {
    await prisma.user.createMany({
        data: [{ name: 'jean', age: 25 }, { name: 'marc', age: 23 }],
    })
}

app.get('/users', async (req, res) => {
    const users = await prisma.user.findMany()

    return res.status(200).json(users)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Let's decrypt the new lines:

```js
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter })
```

Those two lines are creating the driver with the url of our `.env`, then the
Prisma client that goes through it. We create it once, at the top, and all
the routes use the same one.

```js
if (await prisma.user.count() === 0) {
    await prisma.user.createMany({
        data: [{ name: 'jean', age: 25 }, { name: 'marc', age: 23 }],
    })
}
```

At the launch, if the table is empty we put 2 users into it, so we never have to
fill the database by hand. And with the `count` they are not added twice when we
relaunch the API.

```js
    const users = await prisma.user.findMany()
```

And this is our first route, `prisma.user` exists because we have a `User`
model, and `findMany()` gives all the rows, the same as a `SELECT *`.

Launch it:

```shell
npx tsx server.js
```

And from another terminal:

```shell
curl http://localhost:8080/users
```

```txt
[{"id":1,"name":"jean","age":25},{"id":2,"name":"marc","age":23}]
```

We never gave an `id`, the database put `1` and `2` by itself.

#### Create and read

Now let's create other users, into the `server.js` before the `app.listen`:

```js
app.post('/users', async (req, res) => {
    if (!req.body?.name)
        return res.sendStatus(400)

    const user = await prisma.user.create({
        data: { name: req.body.name, age: req.body?.age || 0 },
    })

    return res.status(201).json(user)
})

app.get('/users/:id', async (req, res) => {
    const user = await prisma.user.findUnique({
        where: { id: Number(req.params.id) },
    })
    if (!user)
        return res.sendStatus(404)

    return res.status(200).json(user)
})
```

- `create`, we give the columns into `data`, and Prisma gives back the new row
  with its `id`.
- `findUnique`, we give into `where` the column to search on, it must be
  unique, here the `id`. If there is nothing it gives `null`, so we answer
  `404`.

>[!WARNING]
>Everything that comes from the url is a string, `req.params.id` is `"1"` and
>not `1`, that's why we convert it with `Number`. Without it, Prisma refuses
>the value before even asking the database, because our model says `id Int`:
>
>```txt
>Argument `id`: Invalid value provided. Expected Int, provided String.
>```

Relaunch the API (`CTRL+C` then `npx tsx server.js`), create a user and read
them all:

```shell
curl -X POST http://localhost:8080/users -H "Content-Type: application/json" -d '{"name": "paul", "age": 28}'
curl http://localhost:8080/users
```

```txt
{"id":3,"name":"paul","age":28}
[{"id":1,"name":"jean","age":25},{"id":2,"name":"marc","age":23},{"id":3,"name":"paul","age":28}]
```

Now let's read only `jean`, and a user that doesn't exist:

```shell
curl http://localhost:8080/users/1
curl http://localhost:8080/users/42
```

```txt
{"id":1,"name":"jean","age":25}
Not Found
```

#### Update and delete

With this in mind, let's add the last two routes, still before the
`app.listen`:

```js
app.put('/users/:id', async (req, res) => {
    const user = await prisma.user.update({
        where: { id: Number(req.params.id) },
        data: { name: req.body?.name, age: req.body?.age },
    })

    return res.status(200).json(user)
})

app.delete('/users/:id', async (req, res) => {
    await prisma.user.delete({
        where: { id: Number(req.params.id) },
    })

    return res.sendStatus(204)
})
```

Same as the previous, `where` to find the row, and for `update` the new values
into `data`. If the body has no `name`, `req.body?.name` is `undefined`, and
Prisma doesn't touch a field that is `undefined`, so we can update only the
`age`. Relaunch the API, then:

```shell
curl -X PUT http://localhost:8080/users/2 -H "Content-Type: application/json" -d '{"age": 24}'
curl -X DELETE http://localhost:8080/users/1
curl http://localhost:8080/users
```

```txt
{"id":2,"name":"marc","age":24}
[{"id":3,"name":"paul","age":28},{"id":2,"name":"marc","age":24}]
```

`marc` is one year older, and `jean` is gone. Now let's delete `jean` a second
time:

```shell
curl -X DELETE http://localhost:8080/users/1
```

The API answers a `500` (a big HTML page), and into its terminal:

```txt
PrismaClientKnownRequestError:
Invalid `prisma.user.delete()` invocation:


An operation failed because it depends on one or more records that were required but not found. No record was found for a delete.
  code: 'P2025',
  meta: { modelName: 'User', operation: 'a delete' },
  clientVersion: '7.10.1'
}
```

Keep in mind the difference: `findUnique` gives `null` when there is nothing,
but `update` and `delete` throw an error, with the code `P2025` (you will have
exactly the same one with a `PUT` on the user `1`).

We will not overexplain every error code of Prisma, but this one is the one
that you will meet the most, you can find the others here:
https://www.prisma.io/docs/orm/v7/reference/error-reference

Express 5 sends the errors of the `async` routes to the error middleware (the
function with 4 arguments), so we can catch `P2025` at one place for both
routes, just before the `app.listen`:

```js
app.use((err, req, res, next) => {
    if (err.code === 'P2025')
        return res.sendStatus(404)

    return next(err)
})
```

If it's a `P2025` we answer `404`, otherwise we let Express do as before with
`next(err)`.

#### See the SQL

Prisma writes SQL for us, tho it's good to see what it sends. The client has a
`log` option, let's put `query` into it. Here is the whole `server.js`:

```js
// server.js
import 'dotenv/config'
import express from 'express'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter, log: ['query'] })

if (await prisma.user.count() === 0) {
    await prisma.user.createMany({
        data: [{ name: 'jean', age: 25 }, { name: 'marc', age: 23 }],
    })
}

app.get('/users', async (req, res) => {
    const users = await prisma.user.findMany()

    return res.status(200).json(users)
})

app.post('/users', async (req, res) => {
    if (!req.body?.name)
        return res.sendStatus(400)

    const user = await prisma.user.create({
        data: { name: req.body.name, age: req.body?.age || 0 },
    })

    return res.status(201).json(user)
})

app.get('/users/:id', async (req, res) => {
    const user = await prisma.user.findUnique({
        where: { id: Number(req.params.id) },
    })
    if (!user)
        return res.sendStatus(404)

    return res.status(200).json(user)
})

app.put('/users/:id', async (req, res) => {
    const user = await prisma.user.update({
        where: { id: Number(req.params.id) },
        data: { name: req.body?.name, age: req.body?.age },
    })

    return res.status(200).json(user)
})

app.delete('/users/:id', async (req, res) => {
    await prisma.user.delete({
        where: { id: Number(req.params.id) },
    })

    return res.sendStatus(204)
})

app.use((err, req, res, next) => {
    if (err.code === 'P2025')
        return res.sendStatus(404)

    return next(err)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Now each query is printed into the terminal of the API, for example a
`POST /users`:

```txt
prisma:query INSERT INTO "public"."User" ("name","age") VALUES ($1,$2) RETURNING "public"."User"."id", "public"."User"."name", "public"."User"."age"
```

No magic, it's an `INSERT INTO` like the one we wrote by hand. The values are
not into the SQL, they are sent apart (`$1`, `$2`), that's why a name like
`'; DROP TABLE "User"; --` stays a simple name (this attack is a SQL injection,
the [WEB-SECURITY workshop](../../SECURITY/WEB-SECURITY/README.md) shows it).

>[!TIP]
>Every function that we used and the others (`findFirst`,
>`updateMany`, `orderBy`...) are here:
>https://www.prisma.io/docs/orm/v7/prisma-client/queries/crud

You can check that the database is still up:

```shell
docker compose ps
```

And if its `STATUS` is `Up`, relaunch the API and just launch the whole CRUD (if
the first command gives you another `id` than `4`, put yours) !

```shell
curl -X POST http://localhost:8080/users -H "Content-Type: application/json" -d '{"name": "augustin", "age": 31}'
curl http://localhost:8080/users/4
curl -X PUT http://localhost:8080/users/4 -H "Content-Type: application/json" -d '{"name": "auguste"}'
curl -X DELETE http://localhost:8080/users/4
curl -X DELETE http://localhost:8080/users/4
curl http://localhost:8080/users
```

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
