// server.js
import express from 'express'
import pg from 'pg'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

// ask Vault for the current password of the `app` database user
const getCredentials = async () => {
    const res = await fetch(`${process.env.VAULT_ADDR}/v1/database/static-creds/app`, {
        headers: { 'X-Vault-Token': process.env.VAULT_TOKEN },
    })
    const { data } = await res.json()

    return data
}

// build a pool with the credentials Vault gives right now
const createPool = async () => {
    const { username, password } = await getCredentials()

    return new pg.Pool({ host: process.env.DB_HOST, user: username, password, database: 'etna-admin' })
}

let pool = await createPool()

// run a query, if the password was rotated (28P01) ask Vault again and retry once
const query = async (sql, params) => {
    try {
        return await pool.query(sql, params)
    } catch (err) {
        if (err.code !== '28P01') throw err

        pool = await createPool()

        return await pool.query(sql, params)
    }
}

app.get('/notes', async (req, res) => {
    const result = await query('SELECT * FROM notes ORDER BY id')

    return res.status(200).json(result.rows)
})

app.post('/notes', async (req, res) => {
    if (!req.body?.text) return res.sendStatus(400)

    const result = await query('INSERT INTO notes (text) VALUES ($1) RETURNING *', [req.body.text])

    return res.status(201).json(result.rows[0])
})

app.listen(port, () => {
    console.log('server started on port', port)
})
