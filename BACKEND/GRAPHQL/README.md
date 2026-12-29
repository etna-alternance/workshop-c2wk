# Cheat sheet for GraphQL

## GraphQL

### Preamble

GraphQL is a data query and manipulation language that allows specifying what
data is to be retrieved ("declarative data fetching") or modified.

With a REST API the server decides what is into the answer of each route, with
GraphQL there is only one route and it's the client that asks exactly the
fields that it wants.

Facebook created it in 2012 for its mobile app, with 2 problems of REST in
mind: a screen often needs several routes, so several requests and several
round trips on a slow mobile network, and each route sends all its fields even
when the screen shows only one. Of course you can create a special route for
each screen, tho with a website, an iPhone app and an Android app that change
every week, the server team never stops. With GraphQL, one request brings
everything the screen needs, and nothing more, without touching the server.

The price: a schema and functions to write before the first answer, a client
that can ask a very heavy query (so a public API has to put limits), and one
single url, so the usual HTTP cache of the browser doesn't help anymore. For a
small API with a few routes and one website, REST is enough.

GraphQL is not a database, despite the "QL": it sits in front of your data,
whatever it is (PostgreSQL, MongoDB, another API...). In this workshop we will
use simple JavaScript arrays, start with a REST API to see its 2 problems, then
answer the same needs with GraphQL, see what it costs, and create a new user.

### Workshop

Let's create the project and install [Express](https://expressjs.com/) and the
two packages of the
[GraphQL.js documentation](https://www.graphql-js.org/docs/running-an-express-graphql-server/):

```shell
npm init -y
npm pkg set type=module
npm i express graphql graphql-http
```

- `graphql`, the official package for JavaScript, it understands the queries.
- `graphql-http`, plugs it behind a route.

At the top of the project let's create a `data.js` file, with our users and what
they bought:

```js
// data.js
export const users = [
    { id: 1, name: 'jean', age: 25, email: 'jean@etna.local', city: 'Paris' },
    { id: 2, name: 'marc', age: 23, email: 'marc@etna.local', city: 'Lyon' },
    { id: 3, name: 'luc', age: 31, email: 'luc@etna.local', city: 'Paris' },
]

export const orders = [
    { userId: 1, product: 'keyboard', price: 50 },
    { userId: 1, product: 'mouse', price: 20 },
    { userId: 2, product: 'screen', price: 120 },
]
```

#### The problem with REST

Let's say that our mobile app has a screen with the names of all the users, and
the products that `jean` bought. With a REST API, into a `server.js` file:

```js
// server.js
import express from 'express'

import { orders, users } from './data.js'

const app = express()
const port = process.env.PORT || 8080

app.get('/users', (req, res) => res.json(users))

app.get('/users/:id/orders', (req, res) => {
    res.json(orders.filter(order => order.userId === Number(req.params.id)))
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

```shell
node server.js
```

And from another terminal, what the app has to do for this screen:

```shell
curl http://localhost:8080/users
```

```txt
[{"id":1,"name":"jean","age":25,"email":"jean@etna.local","city":"Paris"},{"id":2,"name":"marc","age":23,"email":"marc@etna.local","city":"Lyon"},{"id":3,"name":"luc","age":31,"email":"luc@etna.local","city":"Paris"}]
```

```shell
curl http://localhost:8080/users/1/orders
```

```txt
[{"userId":1,"product":"keyboard","price":50},{"userId":1,"product":"mouse","price":20}]
```

Here are the 2 problems: 2 requests for one screen, and a lot of things that the
screen doesn't show (the ages, the emails, the prices...). With 3 users it's
nothing, with 100 users that have 40 fields each, on a phone, you feel it.

#### Define a schema

With GraphQL we first describe what exists, it's the schema, and how to answer.
Let's replace our routes, first only for the users:

```js
// server.js
import express from 'express'
import { buildSchema } from 'graphql'
import { createHandler } from 'graphql-http/lib/use/express'

import { users } from './data.js'

const app = express()
const port = process.env.PORT || 8080

const schema = buildSchema(`
    type User {
        id: Int
        name: String
        age: Int
        email: String
        city: String
    }

    type Query {
        users: [User]
        user(id: Int!): User
    }
`)

const rootValue = {
    users: () => users,
    user: ({ id }) => users.find(user => user.id === id),
}

app.all('/graphql', createHandler({ schema, rootValue }))

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Let's decrypt the schema, it's written into the GraphQL language, not in
JavaScript:

- `type User`, our own type with its fields.
- `type Query`, what the clients are allowed to ask.
- `users: [User]`, the `[]` means a list of users.
- `user(id: Int!): User`, this one takes an argument, and the `!` means that
  it's mandatory.

And `rootValue` is how we answer: one function for each field of `Query`, we
call them the resolvers. The arguments of the query arrive into the first
parameter.

Relaunch the server (`CTRL+C` then `node server.js`) and let's ask the names of
our users:

```shell
curl -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d '{"query": "{ users { name } }"}'
```

```txt
{"data":{"users":[{"name":"jean"},{"name":"marc"},{"name":"luc"}]}}
```

Only the names, nothing else is here because we didn't ask for it. Change the
query by `{ users { name age } }` and you will have both:

```txt
{"data":{"users":[{"name":"jean","age":25},{"name":"marc","age":23},{"name":"luc","age":31}]}}
```

This is the whole point of GraphQL: same route, same resolver, and the client
chooses what comes back. The answer always has the same shape as the question.

>[!NOTE]
>This part is optional but recommended
>
>Writing the queries into a `curl` is not really friendly, the documentation
>proposes the `ruru` package to have an interface into the browser:
>
>```shell
>npm i ruru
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
> Add this to the `server.js`, relaunch the server and open
> http://localhost:8080 to write your queries with the completion.

#### Follow the links

The "graph" of GraphQL is here: a user has orders, so let's say it into the
schema, and the client will be able to go from one to the other:

```js
// server.js
import express from 'express'
import { buildSchema } from 'graphql'
import { createHandler } from 'graphql-http/lib/use/express'

import { orders, users } from './data.js'

const app = express()
const port = process.env.PORT || 8080

const schema = buildSchema(`
    type Order {
        product: String
        price: Int
    }

    type User {
        id: Int
        name: String
        age: Int
        email: String
        city: String
        orders: [Order]
    }

    type Query {
        users: [User]
        user(id: Int!): User
    }
`)

const withOrders = user => user && ({
    ...user,
    orders: () => {
        console.log('reading the orders of', user.name)

        return orders.filter(order => order.userId === user.id)
    },
})

const rootValue = {
    users: () => users.map(withOrders),
    user: ({ id }) => withOrders(users.find(user => user.id === id)),
}

app.all('/graphql', createHandler({ schema, rootValue }))

app.listen(port, () => {
    console.log('server started on port', port)
})
```

`withOrders` takes a user and adds him an `orders` field, which is not a value
but a function: GraphQL calls it only if the client asks for the orders. The
`console.log` is here to see it (and the `user &&` is for a user that doesn't
exist, there is nothing to add to him).

Relaunch the server, and now the whole screen of our app in one request:

```shell
curl -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d '{"query": "{ users { name } user(id: 1) { orders { product } } }"}'
```

```txt
{"data":{"users":[{"name":"jean"},{"name":"marc"},{"name":"luc"}],"user":{"orders":[{"product":"keyboard"},{"product":"mouse"}]}}}
```

One request instead of 2, and only what the screen shows. On localhost you will
not feel it, but on a phone with a bad network a round trip can easily take
100ms or more, and they add up. And if tomorrow the screen needs the prices, the
app adds `price` to its query, nobody touches the server.

#### Ask the same thing twice

Now let's ask the age of `jean` and the one of `marc`:

```shell
curl -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d '{"query": "{ user(id: 1) { age } user(id: 2) { age } }"}'
```

```txt
{"errors":[{"message":"Fields \"user\" conflict because they have differing arguments. Use different aliases on the fields to fetch both if this was intentional.","locations":[{"line":1,"column":3},{"line":1,"column":23}]}]}
```

Don't panic, the error even gives the solution: the answer has the same shape
as the question, so we can't have two `user` into it. An alias is a name that
we choose, followed by `:`, and it becomes the name of the field into the
answer:

```shell
curl -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d '{"query": "{ jean: user(id: 1) { age } marc: user(id: 2) { age } }"}'
```

```txt
{"data":{"jean":{"age":25},"marc":{"age":23}}}
```

So, what happens if we ask a field that doesn't exist ? Let's try with
`{ users { phone } }`:

```txt
{"errors":[{"message":"Cannot query field \"phone\" on type \"User\".","locations":[{"line":1,"column":11}]}]}
```

The query is refused before calling any resolver. The schema is a contract:
what is not written into it can't be asked.

#### The price of the freedom

The client asks what it wants, so let's ask a lot, all the users with all their
orders:

```shell
curl -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d '{"query": "{ users { name orders { product } } }"}'
```

```txt
{"data":{"users":[{"name":"jean","orders":[{"product":"keyboard"},{"product":"mouse"}]},{"name":"marc","orders":[{"product":"screen"}]},{"name":"luc","orders":[]}]}}
```

It works, tho look at the terminal of the server:

```txt
reading the orders of jean
reading the orders of marc
reading the orders of luc
```

Our resolver was called once for each user. With arrays it's free, with a real
database it's one request for the users, then one more for each of them: 1000
users, 1001 requests to the database, and the client only wrote one small line.
It's called the N+1 problem, it's the most known trap of GraphQL.

>[!NOTE]
>The usual solution is [DataLoader](https://github.com/graphql/dataloader), it
>waits a very short time, collects all the ids and makes one single request for
>all of them. And a public API also puts a limit on the depth or the cost of a
>query. We will not overexplain it here.

#### Create a user

Reading is a `Query`, and everything that modifies the data goes into another
type, the `Mutation`. Let's add it into the schema with its resolver:

```js
// server.js
import express from 'express'
import { buildSchema } from 'graphql'
import { createHandler } from 'graphql-http/lib/use/express'

import { orders, users } from './data.js'

const app = express()
const port = process.env.PORT || 8080

const schema = buildSchema(`
    type Order {
        product: String
        price: Int
    }

    type User {
        id: Int
        name: String
        age: Int
        email: String
        city: String
        orders: [Order]
    }

    type Query {
        users: [User]
        user(id: Int!): User
    }

    type Mutation {
        createUser(name: String!, age: Int): User
    }
`)

const withOrders = user => user && ({
    ...user,
    orders: () => {
        console.log('reading the orders of', user.name)

        return orders.filter(order => order.userId === user.id)
    },
})

const rootValue = {
    users: () => users.map(withOrders),
    user: ({ id }) => withOrders(users.find(user => user.id === id)),
    createUser: ({ name, age }) => {
        const user = { id: users.length + 1, name, age }
        users.push(user)

        return withOrders(user)
    },
}

app.all('/graphql', createHandler({ schema, rootValue }))

app.listen(port, () => {
    console.log('server started on port', port)
})
```

We've defined here a `createUser` mutation that takes a mandatory `name` and
an optional `age`, adds the user to our array and gives him back, so the client
can also choose the fields that it wants from the answer.

Relaunch the server, the query now starts with the `mutation` keyword, and we
have to escape the `"` because we are already into a JSON string:

```shell
curl -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d '{"query": "mutation { createUser(name: \"paul\", age: 28) { id name } }"}'
```

```txt
{"data":{"createUser":{"id":4,"name":"paul"}}}
```

And if `paul` has his `id`, just ask all your users again !

```shell
curl -X POST http://localhost:8080/graphql -H "Content-Type: application/json" -d '{"query": "{ users { id name } }"}'
```
