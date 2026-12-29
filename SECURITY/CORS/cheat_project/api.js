import express from 'express'
import cors from 'cors'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

app.use(cors({
    origin: 'http://localhost:3000',    // who can call the API
    methods: ['GET', 'POST'],           // with which methods
    allowedHeaders: ['Content-Type'],   // with which headers
}))

app.get('/hello', (req, res) => {
    return res.status(200).json({ message: 'hello from the api' })
})

app.post('/hello', (req, res) => {
    const name = req.body?.name || "default_name"

    return res.status(200).json({ message: `hello ${name}` })
})

app.listen(port, () => {
    console.log('api started on port', port)
})
