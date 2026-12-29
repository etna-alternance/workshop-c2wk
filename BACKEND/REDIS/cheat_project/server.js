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

app.post('/users', async (req, res) => {
    if (!req.body?.name)
        return res.sendStatus(400)

    users.push({ name: req.body.name, age: req.body?.age || 0 })

    await clientRedis.del('users')

    return res.sendStatus(201)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
