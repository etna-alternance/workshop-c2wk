// server.js
import express from 'express'
import cookieParser from 'cookie-parser'
import dotenv from 'dotenv'

import { register, login, getRole } from './index.js'
import { enroll, confirm, login2fa } from './routes2fa.js'

dotenv.config()

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())
app.use(cookieParser())

app.post('/register', (req, res) => {
    return register(req, res)
})

app.post('/login', (req, res) => {
    return login(req, res)
})

app.post('/2fa/login', (req, res) => {
    return login2fa(req, res)
})

app.post('/2fa/enroll', (req, res) => {
    return enroll(req, res)
})

app.post('/2fa/confirm', (req, res) => {
    return confirm(req, res)
})

app.post('/getrole', (req, res) => {
    return getRole(req, res)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
