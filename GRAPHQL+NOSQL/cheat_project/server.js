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
