// api.js
import express from 'express'
import cors from 'cors'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())
app.use(cors({ origin: 'http://localhost:3000' }))

let todos = [{ id: 1, text: 'learn CORS' }]
let nextId = 2

app.get('/todos', (req, res) => {
    return res.status(200).json(todos)
})

app.post('/todos', (req, res) => {
    if (!req.body?.text)
        return res.sendStatus(400)

    const todo = { id: nextId++, text: req.body.text }
    todos.push(todo)

    return res.status(201).json(todo)
})

app.delete('/todos/:id', (req, res) => {
    todos = todos.filter((todo) => todo.id !== Number(req.params.id))

    return res.sendStatus(204)
})

app.listen(port, () => {
    console.log('api started on port', port)
})
