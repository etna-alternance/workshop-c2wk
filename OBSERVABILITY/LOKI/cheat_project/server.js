// server.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080

app.get('/hello', (req, res) => {
    console.log('info: someone said hello')

    return res.status(200).json({ message: 'hello from the micro-service' })
})

app.get('/error', (req, res) => {
    console.error('error: something is broken')

    return res.sendStatus(500)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
