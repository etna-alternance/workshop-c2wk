import express from 'express'
import pg from 'pg'

const app = express()
const port = process.env.PORT || 8080
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })

await db.query('CREATE TABLE IF NOT EXISTS items (id SERIAL PRIMARY KEY, user_id INT NOT NULL, name TEXT NOT NULL, price NUMERIC NOT NULL)')

app.use(express.json())

app.post('/cart/:userId/items', async (req, res) => {
    if (!req.body?.name || !req.body?.price) return res.sendStatus(400)

    // the cart never reads the users database, it asks the users service
    const user = await fetch(`http://users:8080/users/${req.params.userId}`).catch(() => null)
    if (!user) return res.status(502).json({ error: 'users is not reachable' })
    if (user.status === 404) return res.status(404).json({ error: 'unknown user' })

    const { rows } = await db.query(
        'INSERT INTO items (user_id, name, price) VALUES ($1, $2, $3) RETURNING id, name, price::float',
        [req.params.userId, req.body.name, req.body.price])
    return res.status(201).json(rows[0])
})

app.get('/cart/:userId', async (req, res) => {
    const { rows } = await db.query('SELECT id, name, price::float FROM items WHERE user_id = $1 ORDER BY id', [req.params.userId])
    const total = rows.reduce((sum, item) => sum + item.price, 0)

    return res.status(200).json({ items: rows, total })
})

app.delete('/cart/:userId', async (req, res) => {
    await db.query('DELETE FROM items WHERE user_id = $1', [req.params.userId])
    return res.sendStatus(204)
})

app.listen(port, () => {
    console.log('cart started on port', port)
})
