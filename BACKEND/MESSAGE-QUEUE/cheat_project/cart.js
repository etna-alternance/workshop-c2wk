import express from 'express'
import { log } from './logger.js'

const app = express()
const port = process.env.PORT || 8080

let cart = []

app.use(express.json())

app.post('/cart', async (req, res) => {
    const answer = await fetch(`http://items:8080/items/${req.body?.id}`)

    if (!answer.ok) {
        await log('cart', 'warn', `item ${req.body?.id} can't be added`)

        return res.sendStatus(404)
    }

    const item = await answer.json()
    cart.push(item)

    await log('cart', 'info', `${item.name} added to the cart`)

    return res.status(201).json(cart)
})

app.post('/cart/checkout', async (req, res) => {
    const total = cart.reduce((sum, item) => sum + item.price, 0)

    const answer = await fetch('http://payment:8080/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: total })
    })

    if (!answer.ok) {
        await log('cart', 'error', `checkout of ${total}€ failed`)

        return res.sendStatus(402)
    }

    cart = []
    await log('cart', 'info', `checkout of ${total}€ done`)

    return res.sendStatus(200)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
