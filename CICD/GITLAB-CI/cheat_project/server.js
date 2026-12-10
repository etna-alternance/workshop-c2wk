import express from 'express'

import { sum } from './sum.js'

const app = express()
const port = process.env.PORT || 8080

app.get('/sum', (req, res) => {
    const a = Number(req.query?.a) || 0
    const b = Number(req.query?.b) || 0

    return res.status(200).json({ result: sum(a, b) })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
