// db.js
import bcrypt from 'bcrypt'
import sqlite3 from 'sqlite3'

export const db = new sqlite3.Database(':memory:')

db.serialize(() => {
    db.run("CREATE TABLE IF NOT EXISTS users (name VARCHAR(255), password VARCHAR(255))")

    for (const name of ['marc', 'jean']) {
        db.run('INSERT INTO users (name, password) VALUES (?, ?)', [name, bcrypt.hashSync('etna-password', 10)])
    }
})
