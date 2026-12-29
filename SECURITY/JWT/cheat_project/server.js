import express from 'express'
import cookieParser from 'cookie-parser'
import dotenv from 'dotenv'

import { register, login, getRole } from './index.js'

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

app.post('/getrole', (req, res) => {
    return getRole(req, res)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
