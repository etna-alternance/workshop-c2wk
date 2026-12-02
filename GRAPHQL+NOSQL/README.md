# Cheat sheet for GraphQL & NoSQL

## NoSQL

### Preamble

NoSQL (originally meaning "not only SQL") refers to a type of database design
that stores and retrieves data differently from the traditional table-based
structure of relational databases.

There are many of them (key-value, graph, columns...), here we will use
[MongoDB](https://www.mongodb.com/), a document one: the data is stored as
documents that look like JSON, and two documents don't need to have the same
fields.

In this workshop we will launch a MongoDB with Docker, create and read users by
hand, then do the same from `Node.JS`.

### Workshop

Let's look into the [Docker Hub page of MongoDB](https://hub.docker.com/_/mongo)
and let's find how to launch it, if you go down to the "via `docker compose`"
part you can see:

```yaml
services:
  mongo:
    image: mongo
    restart: always
    environment:
      MONGO_INITDB_ROOT_USERNAME: root
      MONGO_INITDB_ROOT_PASSWORD: example

  mongo-express:
    image: mongo-express
    restart: always
    ports:
      - 8081:8081
    environment:
      ME_CONFIG_MONGODB_URL: mongodb://root:example@mongo:27017/
      ME_CONFIG_BASICAUTH_ENABLED: true
      ME_CONFIG_BASICAUTH_USERNAME: mongoexpressuser
      ME_CONFIG_BASICAUTH_PASSWORD: mongoexpresspass
```

Way too much, let's remove the un-used parts. The `mongo-express` service is a
web interface, we don't need it, and we don't need the `restart` either.

Then let's put our own user and password, and open the `27017` port which is
the default one of MongoDB, into a `compose.yml` file:

```yaml
services:
  mongo:
    image: mongo:9
    ports:
      - "27017:27017"
    environment:
      MONGO_INITDB_ROOT_USERNAME: etna-admin
      MONGO_INITDB_ROOT_PASSWORD: etna-password
```

Now you can launch your MongoDB !

```shell
docker compose up -d
```

#### Play with the documents

MongoDB comes with its own shell, `mongosh`, it's already into the container
so let's open it with our user:

```shell
docker compose exec mongo mongosh -u etna-admin -p etna-password
```

You will have a lot of text and warnings but keep your calm, the only
important thing is the last line, the prompt, which tells into which database
you are:

```txt
test>
```

>[!NOTE]
>The words are not the same as in SQL, here is a quick showdown of what you
>have to remember:
>
> - a `table` -> a `collection`
> - a `row` -> a `document`
> - a `column` -> a `field`

Let's create our first documents:

```txt
test> use workshop
switched to db workshop
workshop> db.users.insertOne({ name: 'jean', age: 25 })
{
  acknowledged: true,
  insertedId: ObjectId('6afa381c0e7b9529998aba30')
}
workshop> db.users.insertOne({ name: 'marc', age: 23, city: 'Paris' })
{
  acknowledged: true,
  insertedId: ObjectId('6afa381c0e7b9529998aba31')
}
```

The interesting part is everything that we didn't do: no `CREATE DATABASE`, no
`CREATE TABLE`, the `workshop` database and the `users` collection are created
when the first document arrives. And `marc` has a `city` field that `jean`
doesn't have, MongoDB doesn't care.

Now let's read them:

```txt
workshop> db.users.find()
[
  { _id: ObjectId('6afa381c0e7b9529998aba30'), name: 'jean', age: 25 },
  {
    _id: ObjectId('6afa381c0e7b9529998aba31'),
    name: 'marc',
    age: 23,
    city: 'Paris'
  }
]
workshop> db.users.find({ age: { $gt: 24 } })
[
  { _id: ObjectId('6afa381c0e7b9529998aba30'), name: 'jean', age: 25 }
]
```

- `db.users.find()`, all the documents of the collection (= `SELECT * FROM users`).
- `db.users.find({ age: { $gt: 24 } })`, only the ones with an `age` greater
  than `24` (= `WHERE age > 24`), the filter is a document too.
- `_id`, we never wrote it, MongoDB adds this unique id on every document.

And to finish the update and the delete, the first document is always the
filter:

```txt
workshop> db.users.updateOne({ name: 'jean' }, { $set: { age: 26 } })
{
  acknowledged: true,
  insertedId: null,
  matchedCount: 1,
  modifiedCount: 1,
  upsertedCount: 0
}
workshop> db.users.deleteOne({ name: 'marc' })
{ acknowledged: true, deletedCount: 1 }
```

You can leave the shell with `exit`.

>[!NOTE]
>We will not overexplain every operator (`$gt`, `$set`...), you can find
>whatever you want here: https://www.mongodb.com/docs/manual/crud/

#### Connect Node.JS

Initialize the Node.JS project creating the `package.json`:

```shell
npm init -y
npm pkg set type=module
```

>[!WARNING]
>`npm` takes the name of your folder as the name of the project, and it fails
>with `Invalid name` if there is a special char into it (a `+` for example).
>Rename your folder if it's the case.

Let's look into the [MongoDB documentation for Node.JS](https://www.mongodb.com/docs/drivers/node/current/),
the official package is named `mongodb`:

```shell
npm install mongodb
```

At the top of the project let's create a `db.js` file:

```js
// db.js
import { MongoClient } from 'mongodb'

const MONGO_URL = process.env.MONGO_URL || 'mongodb://etna-admin:etna-password@localhost:27017'

export const client = new MongoClient(MONGO_URL)

export const users = client.db('workshop').collection('users')
```

The url follows this pattern: `mongodb://user:password@host:port`, with the
values of our `compose.yml`.

Then we take the `workshop` database and its `users` collection, same as the
`use workshop` and `db.users` that we typed by hand, and we export it to use it
from the other files.

>[!WARNING]
>The password is into the code here, **ONLY IN LOCAL STATE**, a real one comes
>from the environment and is never committed.

#### Fill the collection

Now we can use it, let's create a `seed.js` file to fill the collection with
3 users:

```js
// seed.js
import { client, users } from './db.js'

await users.deleteMany({})

await users.insertMany([
    { name: 'jean', age: 25 },
    { name: 'marc', age: 23 },
    { name: 'augustin', age: 31 },
])

console.log(await users.find().toArray())

await client.close()
```

Those are the same functions as into the shell: we empty the collection with
`deleteMany` and an empty filter, we insert 3 documents at once, and we print
everything. The only difference is the `toArray()` after the `find`.

```shell
node seed.js
```

```txt
[
  {
    _id: new ObjectId('6afa3848b0cc655990f8e1b6'),
    name: 'jean',
    age: 25
  },
  {
    _id: new ObjectId('6afa3848b0cc655990f8e1b7'),
    name: 'marc',
    age: 23
  },
  {
    _id: new ObjectId('6afa3848b0cc655990f8e1b8'),
    name: 'augustin',
    age: 31
  }
]
```

---
## GraphQL

### Preamble

GraphQL is a data query and manipulation language that allows specifying what
data is to be retrieved ("declarative data fetching") or modified.

With a REST API the server decides what is into the answer of each route, with
GraphQL there is only one route and it's the client that asks exactly the
fields that it wants.

In this workshop we will create a GraphQL API with `Node.JS` on top of the
MongoDB of the previous part, to read our users, choose their fields and
create a new one.

### Workshop

Let's look into the [GraphQL.js documentation](https://www.graphql-js.org/docs/getting-started/),
it's the official package for JavaScript, and you can see into the "Setting Up
Your Project" part:

```shell
npm install graphql
```

I'm using the previous part of this workshop, so the `package.json` and the
`db.js` are already here.

#### Define a schema

Let's learn the 3 things that we need for a GraphQL API, without any server
for now, into a `server.js` file:

```js
// server.js
import { graphql, buildSchema } from 'graphql'

const schema = buildSchema(`
    type Query {
        hello: String
    }
`)

const rootValue = {
    hello: () => 'Hello world !',
}

const response = await graphql({ schema, source: '{ hello }', rootValue })

console.log(response)
```

- `schema`, what the clients are allowed to ask, here only one thing: `hello`
  which gives a `String`. It's written into the GraphQL language, not in
  JavaScript.
- `rootValue`, how we answer: one function for each field of the schema, we
  call them the resolvers.
- `source`, what the client asks, here `{ hello }`.

```shell
node server.js
```

```txt
{ data: [Object: null prototype] { hello: 'Hello world !' } }
```

The answer has the same shape as the question, we asked `{ hello }` and we
have a `hello` into `data`.

#### Serve it over HTTP

Our clients will not launch a script, so let's put it behind a route. Into the
[same documentation](https://www.graphql-js.org/docs/running-an-express-graphql-server/)
you can see the two packages that we need:

```shell
npm install express graphql-http
```

And we replace the `graphql` function by the handler of `graphql-http`:

```js
// server.js
import express from 'express'
import { buildSchema } from 'graphql'
import { createHandler } from 'graphql-http/lib/use/express'

const app = express()
const port = process.env.PORT || 8080

const schema = buildSchema(`
    type Query {
        hello: String
    }
`)

const rootValue = {
    hello: () => 'Hello world !',
}

app.all('/graphql', createHandler({ schema, rootValue }))

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Same as the previous, but this time the `source` is not into our code anymore,
it comes from the request. Launch it and from another terminal send the query:

```shell
node server.js
```

```shell
curl -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d '{"query": "{ hello }"}'
```

```txt
{"data":{"hello":"Hello world !"}}
```

So a GraphQL request is just a `POST` on `/graphql` with the query into a JSON
body, and it will always be this route, whatever we ask.

#### Read the users

Now we can plug our MongoDB. We need to describe what a user is into the
schema, and two things to ask: all the users, or one of them by its name.

```js
// server.js
import express from 'express'
import { buildSchema } from 'graphql'
import { createHandler } from 'graphql-http/lib/use/express'

import { users } from './db.js'

const app = express()
const port = process.env.PORT || 8080

const schema = buildSchema(`
    type User {
        name: String
        age: Int
    }

    type Query {
        users: [User]
        user(name: String!): User
    }
`)

const rootValue = {
    users: () => users.find().toArray(),
    user: ({ name }) => users.findOne({ name }),
}

app.all('/graphql', createHandler({ schema, rootValue }))

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Let's decrypt the schema:

- `type User`, our own type with its two fields.
- `users: [User]`, the `[]` means a list of users.
- `user(name: String!): User`, this one takes an argument, and the `!` means
  that it's mandatory.

And the resolvers are simply the functions of our `db.js`, the arguments of the
query arrive into the first parameter.

Relaunch the server (`CTRL+C` then `node server.js`) and let's ask the names of
our users:

```shell
curl -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d '{"query": "{ users { name } }"}'
```

```txt
{"data":{"users":[{"name":"jean"},{"name":"marc"},{"name":"augustin"}]}}
```

Only the names, the `age` is not here because we didn't ask for it. Change the
query by `{ users { name age } }` and you will have both:

```txt
{"data":{"users":[{"name":"jean","age":25},{"name":"marc","age":23},{"name":"augustin","age":31}]}}
```

This is the whole point of GraphQL: same route, same resolver, and the client
chooses what comes back.

For the query with an argument we have to escape the `"` because we are
already into a JSON string:

```shell
curl -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d '{"query": "{ user(name: \"jean\") { age } }"}'
```

```txt
{"data":{"user":{"age":25}}}
```

So, what happens if we ask a field that doesn't exist ? Let's try with
`{ users { email } }`:

```txt
{"errors":[{"message":"Cannot query field \"email\" on type \"User\".","locations":[{"line":1,"column":11}]}]}
```

The query is refused before calling any resolver. MongoDB accepts whatever
document, but the schema is a contract: what is not written into it can't be
asked.

>[!NOTE]
>This part is optional but recommended
>
>Writing the queries into a `curl` is not really friendly, the documentation
>proposes the `ruru` package to have an interface into the browser:
>
>```shell
>npm install ruru
>```
>
>```js
>import { ruruHTML } from 'ruru/server'
>
>app.get('/', (req, res) => {
>    res.type('html')
>    res.end(ruruHTML({ endpoint: '/graphql' }))
>})
>```
>
> Relaunch the server and open http://localhost:8080 to write your queries
> with the completion.

#### Create a user

Reading is a `Query`, and everything that modifies the data goes into another
type, the `Mutation`. Let's add it into the schema with its resolver:

```js
// server.js
import express from 'express'
import { buildSchema } from 'graphql'
import { createHandler } from 'graphql-http/lib/use/express'

import { users } from './db.js'

const app = express()
const port = process.env.PORT || 8080

const schema = buildSchema(`
    type User {
        name: String
        age: Int
    }

    type Query {
        users: [User]
        user(name: String!): User
    }

    type Mutation {
        createUser(name: String!, age: Int): User
    }
`)

const rootValue = {
    users: () => users.find().toArray(),
    user: ({ name }) => users.findOne({ name }),
    createUser: async ({ name, age }) => {
        await users.insertOne({ name, age })

        return { name, age }
    },
}

app.all('/graphql', createHandler({ schema, rootValue }))

app.listen(port, () => {
    console.log('server started on port', port)
})
```

We've defined here a `createUser` mutation that takes a mandatory `name` and
an optional `age`, inserts the document and gives back the user, so the client
can also choose the fields that it wants from the answer.

Relaunch the server, the query now starts with the `mutation` keyword:

```shell
curl -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d '{"query": "mutation { createUser(name: \"paul\", age: 28) { name } }"}'
```

```txt
{"data":{"createUser":{"name":"paul"}}}
```

You can check that `paul` is really into the database using this command:

```shell
docker compose exec mongo mongosh -u etna-admin -p etna-password --quiet --eval "db.getSiblingDB('workshop').users.find({ name: 'paul' })"
```

And if he's here, just ask all your users again !
