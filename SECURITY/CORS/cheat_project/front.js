// front.js
import express from 'express'

const app = express()
const port = 3000

app.get('/', (req, res) => {
    return res.sendFile('index.html', { root: '.' })
})

app.listen(port, () => {
    console.log('front started on port', port)
})
