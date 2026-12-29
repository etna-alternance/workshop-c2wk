import express from 'express'

import { total } from './cart.js'
import { shipping } from './shipping.js'

export const app = express()

app.disable('x-powered-by')

const buildQuote = (query, title) => {
    const items = JSON.parse(query.items || '[]')
    const amount = total(items)
    const delivery = shipping(
        Number(query.weight),
        query.country,
        query.express === 'yes',
    )
    const tax = amount * 0.2
    const all = amount + tax + delivery
    const label = `${title} for ${items.length} items`
    const rounded = Math.round(all * 100) / 100

    return { label, amount, tax, delivery, all, rounded }
}

app.get('/quote', (req, res) => {
    return res.status(200).json(buildQuote(req.query, 'Quote'))
})

app.get('/invoice', (req, res) => {
    return res.status(200).json(buildQuote(req.query, 'Invoice'))
})

app.get('/admin', (req, res) => {
    const adminToken = process.env.ADMIN_TOKEN

    if (adminToken && req.query.token === adminToken) {
        return res.sendStatus(200)
    }

    return res.sendStatus(401)
})
