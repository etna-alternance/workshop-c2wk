import express from 'express'

const app = express()
const port = process.env.PORT || 8080
const name = process.env.NAME || 'app'

app.get('/', (req, res) => {
    return res.status(200).json({ message: `hello from ${name}` })
})

app.listen(port, () => {
    console.log(name, 'started on port', port)
})
