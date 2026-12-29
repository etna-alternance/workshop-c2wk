// server.js
import express from 'express'
import cors from 'cors'

const app = express()
const port = process.env.PORT || 8080

app.use(cors())
app.use(express.json())

const users = [{ username: 'jean', password: 'password' }]
const sessions = {}

app.post('/register', (req, res) => {
    if (!req.body?.username || !req.body?.password)
        return res.sendStatus(400)

    if (users.some((user) => user.username === req.body.username))
        return res.sendStatus(409)

    users.push({ username: req.body.username, password: req.body.password })

    return res.sendStatus(201)
})

app.post('/login', (req, res) => {
    const user = users.find((user) => user.username === req.body?.username && user.password === req.body?.password)
    if (!user)
        return res.sendStatus(401)

    const token = crypto.randomUUID()
    sessions[token] = user.username

    return res.status(200).json({ token })
})

app.get('/me', (req, res) => {
    const token = req.headers.authorization?.replace('Bearer ', '')
    if (!sessions[token])
        return res.sendStatus(401)

    return res.status(200).json({ username: sessions[token] })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
