// server.js
import 'dotenv/config'
import express from 'express'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter, log: ['query'] })

if (await prisma.user.count() === 0) {
    await prisma.user.createMany({
        data: [{ name: 'jean', age: 25 }, { name: 'marc', age: 23 }],
    })
}

app.get('/users', async (req, res) => {
    const users = await prisma.user.findMany()

    return res.status(200).json(users)
})

app.post('/users', async (req, res) => {
    if (!req.body?.name)
        return res.sendStatus(400)

    const user = await prisma.user.create({
        data: { name: req.body.name, age: req.body?.age || 0 },
    })

    return res.status(201).json(user)
})

app.get('/users/:id', async (req, res) => {
    const user = await prisma.user.findUnique({
        where: { id: Number(req.params.id) },
    })
    if (!user)
        return res.sendStatus(404)

    return res.status(200).json(user)
})

app.put('/users/:id', async (req, res) => {
    const user = await prisma.user.update({
        where: { id: Number(req.params.id) },
        data: { name: req.body?.name, age: req.body?.age },
    })

    return res.status(200).json(user)
})

app.delete('/users/:id', async (req, res) => {
    await prisma.user.delete({
        where: { id: Number(req.params.id) },
    })

    return res.sendStatus(204)
})

app.use((err, req, res, next) => {
    if (err.code === 'P2025')
        return res.sendStatus(404)

    return next(err)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
