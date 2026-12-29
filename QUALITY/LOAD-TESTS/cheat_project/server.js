// server.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080

// wait without blocking the server, like a call to a database
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// keep the server busy, like a real computation
const compute = (ms) => {
    const end = Date.now() + ms
    while (Date.now() < end) {}
}

app.get('/telemetry', async (req, res) => {
    compute(5)

    // 3 requests out of 100 are slow, the others are fast
    if (Math.random() < 0.03) {
        await sleep(500 + Math.random() * 500)
    } else {
        await sleep(10 + Math.random() * 20)
    }

    // 1 request out of 200 fails
    if (Math.random() < 0.005) {
        return res.sendStatus(500)
    }

    return res.status(200).json({
        temperature: Math.round(Math.random() * 40),
        humidity: Math.round(Math.random() * 100),
        battery: Math.round(Math.random() * 100),
    })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
