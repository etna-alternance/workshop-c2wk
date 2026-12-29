import express from 'express'
import { log } from './logger.js'

const app = express()
const port = process.env.PORT || 8080

const items = [
    { id: 1, name: 'keyboard', price: 30 },
    { id: 2, name: 'mouse', price: 15 },
    { id: 3, name: 'screen', price: 150 }
]

app.get('/items', async (req, res) => {
    await log('items', 'info', 'list of items asked')

    return res.status(200).json(items)
})

app.get('/items/:id', async (req, res) => {
    const item = items.find((item) => item.id === Number(req.params.id))

    if (!item) {
        await log('items', 'warn', `item ${req.params.id} not found`)

        return res.sendStatus(404)
    }

    await log('items', 'info', `item ${item.name} asked`)

    return res.status(200).json(item)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
