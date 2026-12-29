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
