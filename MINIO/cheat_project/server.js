import express from 'express'

import { storage, BUCKET } from './storage.js'

const app = express()
const port = process.env.PORT || 8080

app.put('/files/:name', async (req, res) => {
    await storage.putObject(BUCKET, req.params.name, req)

    return res.sendStatus(201)
})

app.get('/files', async (req, res) => {
    const files = []

    for await (const file of storage.listObjects(BUCKET)) {
        files.push({ name: file.name, size: file.size })
    }

    return res.status(200).json(files)
})

app.get('/files/:name', async (req, res) => {
    try {
        const file = await storage.getObject(BUCKET, req.params.name)

        return file.pipe(res)
    } catch (err) {
        return res.sendStatus(404)
    }
})

app.get('/files/:name/link', async (req, res) => {
    const url = await storage.presignedGetObject(BUCKET, req.params.name, 60)

    return res.status(200).json({ url })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
