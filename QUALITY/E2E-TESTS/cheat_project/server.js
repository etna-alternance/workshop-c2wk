// server.js
import express from 'express'
import jwt from 'jsonwebtoken'

import { pool, initDb } from './db.js'

const app = express()
const port = process.env.PORT || 8080
const secret = process.env.JWT_SECRET || 'etna-secret'

app.use(express.json())
app.use(express.static('public'))

// Reads the token of the Authorization header and puts the user id into req.userId
const auth = (req, res, next) => {
    try {
        const token = req.headers.authorization?.replace('Bearer ', '')
        req.userId = jwt.verify(token, secret).id
        next()
    } catch {
        res.sendStatus(401)
    }
}

app.post('/register', async (req, res) => {
    if (!req.body?.username || !req.body?.password)
        return res.sendStatus(400)

    try {
        await pool.query('INSERT INTO users (username, password) VALUES ($1, $2)',
            [req.body.username, req.body.password])
    } catch (error) {
        return res.sendStatus(error.code === '23505' ? 409 : 500)
    }

    return res.sendStatus(201)
})

app.post('/login', async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM users WHERE username = $1', [req.body?.username])
    const user = rows[0]
    if (!user || user.password !== req.body.password)
        return res.sendStatus(401)

    return res.status(200).json({ token: jwt.sign({ id: user.id }, secret) })
})

app.get('/tasks', auth, async (req, res) => {
    const { rows } = await pool.query('SELECT id, title, done FROM tasks WHERE user_id = $1 ORDER BY id', [req.userId])
    return res.status(200).json(rows)
})

app.post('/tasks', auth, async (req, res) => {
    if (!req.body?.title)
        return res.sendStatus(400)

    const { rows } = await pool.query('INSERT INTO tasks (user_id, title) VALUES ($1, $2) RETURNING id, title, done',
        [req.userId, req.body.title])
    return res.status(201).json(rows[0])
})

app.get('/tasks/:id', auth, async (req, res) => {
    const { rows } = await pool.query('SELECT id, title, done FROM tasks WHERE id = $1 AND user_id = $2',
        [req.params.id, req.userId])
    if (!rows[0])
        return res.sendStatus(404)

    return res.status(200).json(rows[0])
})

app.delete('/tasks/:id', auth, async (req, res) => {
    const { rowCount } = await pool.query('DELETE FROM tasks WHERE id = $1 AND user_id = $2',
        [req.params.id, req.userId])

    return res.sendStatus(rowCount ? 204 : 404)
})

await initDb()

app.listen(port, () => {
    console.log('server started on port', port)
})
