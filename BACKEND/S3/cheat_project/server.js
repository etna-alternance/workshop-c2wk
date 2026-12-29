import express from 'express'
import {
    GetObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

import { storage, BUCKET } from './storage.js'

const app = express()
const port = process.env.PORT || 8080

app.put('/files/:name', async (req, res) => {
    await storage.send(new PutObjectCommand({
        Bucket: BUCKET,
        Key: req.params.name,
        Body: req,
        ContentLength: Number(req.headers['content-length']),
    }))

    return res.sendStatus(201)
})

app.get('/files', async (req, res) => {
    const { Contents = [] } = await storage.send(new ListObjectsV2Command({ Bucket: BUCKET }))

    return res.status(200).json(Contents.map((file) => ({ name: file.Key, size: file.Size })))
})

app.get('/files/:name', async (req, res) => {
    try {
        const file = await storage.send(new GetObjectCommand({ Bucket: BUCKET, Key: req.params.name }))

        return file.Body.pipe(res)
    } catch (err) {
        return res.sendStatus(404)
    }
})

app.get('/files/:name/link', async (req, res) => {
    const command = new GetObjectCommand({ Bucket: BUCKET, Key: req.params.name })
    const url = await getSignedUrl(storage, command, { expiresIn: 60 })

    return res.status(200).json({ url })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
