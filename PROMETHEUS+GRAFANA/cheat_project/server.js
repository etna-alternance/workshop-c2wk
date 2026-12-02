import express from 'express'
import client from '@prometheus-io/client'

const app = express()
const port = process.env.PORT || 8080

client.collectDefaultMetrics()

const requests = new client.Counter({
    name: 'http_requests_total',            // name of the metric
    help: 'Total of requests received',     // description of the metric
    labelNames: ['path', 'status'],         // labels to split the metric
})

app.get('/hello', (req, res) => {
    requests.inc({ path: '/hello', status: 200 })

    return res.status(200).json({ message: 'hello from the micro-service' })
})

app.get('/error', (req, res) => {
    requests.inc({ path: '/error', status: 500 })

    return res.sendStatus(500)
})

app.get('/metrics', async (req, res) => {
    res.type(client.register.contentType)

    return res.send(await client.register.metrics())
})

app.listen(port, () => {
    console.log('server started on port', port)
})
