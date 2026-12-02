import { client, users } from './db.js'

await users.deleteMany({})

await users.insertMany([
    { name: 'jean', age: 25 },
    { name: 'marc', age: 23 },
    { name: 'augustin', age: 31 },
])

console.log(await users.find().toArray())

await client.close()
