// server.js
import express from 'express'
import WebSocket, { WebSocketServer } from 'ws'

const app = express()
const port = process.env.PORT || 8090

app.use(express.static('public'))

const server = app.listen(port, () => {
    console.log('server started on port', port)
})

const wss = new WebSocketServer({ server })

function broadcast(message) {
    const data = JSON.stringify(message)

    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN)
            client.send(data)
    })
}

function sendOnline() {
    const names = [...wss.clients].map((client) => client.name)
    broadcast({ type: 'online', names })
}

wss.on('connection', (socket) => {
    socket.on('error', console.error)

    socket.on('message', (data) => {
        const message = JSON.parse(data)

        if (message.type === 'join') {
            socket.name = message.name
            return sendOnline()
        }

        broadcast(message)
    })

    socket.on('close', () => sendOnline())
})
