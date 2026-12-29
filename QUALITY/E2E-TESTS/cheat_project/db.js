// db.js
import pg from 'pg'

export const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL || 'postgres://etna-admin:etna-password@localhost:5432/tasks',
})

// Creates the tables if they are not there yet
export const initDb = async () => {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tasks (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id),
            title TEXT NOT NULL,
            done BOOLEAN NOT NULL DEFAULT false
        );
    `)
}
