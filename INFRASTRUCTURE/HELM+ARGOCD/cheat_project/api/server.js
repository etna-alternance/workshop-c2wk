import express from 'express'
import os from 'os'

const app = express()
const port = process.env.PORT || 8080

app.get('/', (req, res) => {
    return res.status(200).json({ message: process.env.GREETING || 'hello from the tasks api', pod: os.hostname() })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
