import sqlite3 from 'sqlite3'

export const db = new sqlite3.Database(':memory:')

db.serialize(() => {
    db.run("CREATE TABLE IF NOT EXISTS users (name VARCHAR(255), role VARCHAR(255))")
    db.run("INSERT INTO users (name, role) VALUES ('marc', 'admin'), ('jean', 'user')")
})
