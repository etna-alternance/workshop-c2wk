import express from 'express'

import { products } from './db.js'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

app.get('/products', async (req, res) => {
    res.json(await products.find().toArray())
})

app.post('/products', async (req, res) => {
    if (typeof req.body?.name !== 'string' || typeof req.body.price !== 'number')
        return res.sendStatus(400)

    await products.insertOne(req.body)

    return res.sendStatus(201)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
