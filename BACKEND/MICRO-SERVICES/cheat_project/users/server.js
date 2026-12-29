import express from 'express'
import pg from 'pg'

const app = express()
const port = process.env.PORT || 8080
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })

await db.query('CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY, name TEXT NOT NULL)')
// the first user, only if the table is empty
await db.query("INSERT INTO users (name) SELECT 'alice' WHERE NOT EXISTS (SELECT 1 FROM users)")

app.use(express.json())

app.post('/users', async (req, res) => {
    if (!req.body?.name) return res.sendStatus(400)

    const { rows } = await db.query('INSERT INTO users (name) VALUES ($1) RETURNING *', [req.body.name])
    return res.status(201).json(rows[0])
})

app.get('/users/:id', async (req, res) => {
    const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [req.params.id])
    if (rows.length === 0) return res.sendStatus(404)

    return res.status(200).json(rows[0])
})

app.listen(port, () => {
    console.log('users started on port', port)
})
