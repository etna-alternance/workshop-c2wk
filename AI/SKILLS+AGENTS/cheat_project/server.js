import express from 'express'

const app = express()
const port = process.env.PORT || 8080

const password = 'etna-password'

app.get('/login', (req, res) => {
    console.log('login with', req.query.password)
    if (req.query.password !== password)
        return res.sendStatus(401)

    return res.sendStatus(200)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
