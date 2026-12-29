// server.js
import express from 'express'
import bcrypt from 'bcrypt'
import { rateLimit } from 'express-rate-limit'

import { db } from './db.js'

const app = express()
const port = process.env.PORT || 8080

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
})

app.use(express.json())

app.post('/register', async (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    const hash = await bcrypt.hash(password, 10)

    db.run(`INSERT INTO users (name, password) VALUES (?, ?)`, [name, hash], (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        return res.sendStatus(201)
    })
})

app.post('/login', limiter, (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    db.get(`SELECT * FROM users WHERE name = ?`, [name], async (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user) {
            return res.sendStatus(401)
        }

        const valid = await bcrypt.compare(password, user.password)

        if (!valid) {
            return res.sendStatus(401)
        }

        return res.status(200).json({ name: user.name })
    })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
