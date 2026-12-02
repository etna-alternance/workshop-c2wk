import express from 'express'
import os from 'os'

const app = express()
const port = process.env.PORT || 8080

app.get('/', (req, res) => {
    return res.status(200).json({ message: 'hello from kubernetes', pod: os.hostname() })
})

app.post('/crash', (req, res) => {
    console.log('crash asked, bye')

    process.exit(1)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
