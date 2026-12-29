// global-setup.js
import { pool } from './db.js'

// Playwright runs it once, before all the tests: empties the tables
export default async () => {
    await pool.query('TRUNCATE users, tasks RESTART IDENTITY')
    await pool.end()
}
