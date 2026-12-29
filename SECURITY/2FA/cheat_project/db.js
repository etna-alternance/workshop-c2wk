// db.js
import sqlite3 from 'sqlite3'

import { hashPassword } from './auth.js'

export const db = new sqlite3.Database(':memory:')

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        name VARCHAR(255),
        role VARCHAR(255),
        password VARCHAR(255),
        totp_secret VARCHAR(255),
        totp_enabled INTEGER DEFAULT 0,
        totp_last_step INTEGER DEFAULT 0
    )`)
    db.run("CREATE TABLE IF NOT EXISTS backup_codes (name VARCHAR(255), hash VARCHAR(255), used INTEGER DEFAULT 0)")
    db.run('INSERT INTO users (name, role, password) VALUES (?, ?, ?)', ['jean', 'user', hashPassword('etna-password')])
})
