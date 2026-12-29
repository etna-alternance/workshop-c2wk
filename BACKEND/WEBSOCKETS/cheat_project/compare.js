// compare.js
import http from 'http'
import WebSocket, { WebSocketServer } from 'ws'

const port = 8091
let last = null // the last message of the server
let requests = 0
let traffic = 0 // bytes through all the connections, in and out

const server = http.createServer((req, res) => {
    requests++
    res.end(JSON.stringify(last))
})
server.on('upgrade', () => requests++)
server.on('connection', (socket) => {
    socket.on('close', () => (traffic += socket.bytesRead + socket.bytesWritten))
})

const wss = new WebSocketServer({ server })

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// The server has a new message after 3.3 seconds
function publish() {
    setTimeout(() => {
        last = { text: 'hello', at: Date.now() }
        wss.clients.forEach((client) => client.send(JSON.stringify(last)))
    }, 3300)
}

function get(agent) {
    return new Promise((resolve) => {
        http.get({ port, agent }, (res) => {
            let body = ''
            res.on('data', (chunk) => (body += chunk))
            res.on('end', () => resolve(JSON.parse(body)))
        })
    })
}

async function polling() {
    const agent = new http.Agent({ keepAlive: true })
    let delay = null
    const timer = setInterval(async () => {
        const message = await get(agent)
        if (message && delay === null) delay = Date.now() - message.at
    }, 1000)
    publish()
    await wait(10000)
    clearInterval(timer)
    agent.destroy()
    return delay
}

async function websocket() {
    let delay = null
    const socket = new WebSocket(`ws://localhost:${port}`)
    socket.on('message', (data) => {
        delay = Date.now() - JSON.parse(data).at
    })
    publish()
    await wait(10000)
    socket.close()
    return delay
}

async function run(name, test) {
    last = null
    requests = 0
    traffic = 0
    const delay = await test()
    await wait(200) // let the connections close
    console.log(`${name}: ${requests} requests, ${traffic} bytes, message received ${delay} ms late`)
}

server.listen(port)
await run('polling every second', polling)
await run('websocket', websocket)
server.close()
wss.close()
