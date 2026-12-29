import express from 'express'
import pg from 'pg'

const app = express()
const port = process.env.PORT || 8080
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })

await db.query('CREATE TABLE IF NOT EXISTS orders (id SERIAL PRIMARY KEY, user_id INT NOT NULL, total NUMERIC NOT NULL, paid_at TIMESTAMPTZ DEFAULT now())')

app.use(express.json())

app.post('/payment/:userId', async (req, res) => {
    const url = `http://cart:8080/cart/${req.params.userId}`

    const cart = await fetch(url).catch(() => null)
    if (!cart) return res.status(502).json({ error: 'cart is not reachable' })

    const { total } = await cart.json()
    if (total === 0) return res.status(400).json({ error: 'empty cart' })

    // the payment is fake: we only store the order, then empty the cart
    const { rows } = await db.query('INSERT INTO orders (user_id, total) VALUES ($1, $2) RETURNING id, user_id, total::float', [req.params.userId, total])
    await fetch(url, { method: 'DELETE' })

    return res.status(201).json(rows[0])
})

app.get('/payment/:userId', async (req, res) => {
    const { rows } = await db.query('SELECT id, total::float, paid_at FROM orders WHERE user_id = $1 ORDER BY id', [req.params.userId])
    return res.status(200).json(rows)
})

app.listen(port, () => {
    console.log('payment started on port', port)
})
