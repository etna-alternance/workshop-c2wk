import express from 'express'
import { log } from './logger.js'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

app.post('/pay', async (req, res) => {
    const amount = req.body?.amount

    if (amount > 100) {
        await log('payment', 'error', `payment of ${amount}€ refused, the card limit is 100€`)

        return res.sendStatus(402)
    }

    await log('payment', 'info', `payment of ${amount}€ accepted`)

    return res.sendStatus(200)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
