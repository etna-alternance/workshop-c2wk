// receiver.js
import express from 'express'

const app = express()
const port = process.env.PORT || 9000

app.use(express.json())

app.post('/', (req, res) => {
    console.log('received a POST:', req.body)
    return res.sendStatus(200)
})

app.listen(port, () => {
    console.log('receiver started on port', port)
})
