import express from 'express'

const app = express()
const port = process.env.PORT || 8080

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const compute = (ms) => {
    const end = Date.now() + ms
    while (Date.now() < end) {}
}

app.get('/telemetry', async (req, res) => {
    compute(5)

    if (Math.random() < 0.03) {
        await sleep(500 + Math.random() * 500)
    } else {
        await sleep(10 + Math.random() * 20)
    }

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
