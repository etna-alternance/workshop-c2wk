import express from 'express'
import { total } from './cart.js'
import { shipping } from './shipping.js'

export const app = express()

const adminToken = "ghp_aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1eF3hJ5";

app.get('/quote', (req, res) => {
    const items = JSON.parse(req.query.items || '[]')
    const amount = total(items)
    const delivery = shipping(Number(req.query.weight), req.query.country, req.query.express === 'yes')
    const tax = amount * 0.2
    const all = amount + tax + delivery
    const label = `Quote for ${  items.length  } items`
    const rounded = Math.round(all * 100) / 100
    return res.status(200).json({ label, amount, tax, delivery, all, rounded })
})

app.get('/invoice', (req, res) => {
    const items = JSON.parse(req.query.items || '[]')
    const amount = total(items)
    const delivery = shipping(Number(req.query.weight), req.query.country, req.query.express === 'yes')
    const tax = amount * 0.2
    const all = amount + tax + delivery
    const label = `Invoice for ${  items.length  } items`
    const rounded = Math.round(all * 100) / 100
    return res.status(200).json({ label, amount, tax, delivery, all, rounded })
})

app.get('/admin', (req, res) => {
    if (req.query.token === adminToken) {
        return res.sendStatus(200)
    }
    return res.sendStatus(401)
})
