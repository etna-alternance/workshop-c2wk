import fs from 'fs'
import express from 'express'
import swaggerUi from 'swagger-ui-express'
import YAML from 'yaml'

const app = express()
const port = process.env.PORT || 8080

const pets = [
    { id: 1, name: 'Rex', tag: 'dog' },
]

const file = fs.readFileSync('./openapi.yml', 'utf8')
const swaggerDocument = YAML.parse(file)

app.use(express.json())
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument))

app.get('/pets', (req, res) => {
    const tag = req.query?.tag

    if (tag) {
        return res.status(200).json(pets.filter((pet) => pet.tag === tag))
    }

    return res.status(200).json(pets)
})

app.post('/pets', (req, res) => {
    const name = req.body?.name
    const tag = req.body?.tag

    if (!name) {
        return res.sendStatus(400)
    }

    const pet = { id: pets.length + 1, name, tag }

    pets.push(pet)

    return res.status(201).json(pet)
})

app.get('/pets/:petId', (req, res) => {
    const pet = pets.find((pet) => pet.id === Number(req.params.petId))

    if (!pet) {
        return res.sendStatus(404)
    }

    return res.status(200).json(pet)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
