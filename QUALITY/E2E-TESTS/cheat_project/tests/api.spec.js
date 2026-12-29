// tests/api.spec.js
import { test, expect } from '@playwright/test'

import { pool } from '../db.js'

test('register, login, create, read back and delete a task', async ({ request }) => {
    const user = { username: 'alice', password: 'wonderland' }

    const register = await request.post('/register', { data: user })
    expect(register.status()).toBe(201)

    const login = await request.post('/login', { data: user })
    expect(login.status()).toBe(200)
    const { token } = await login.json()
    const headers = { Authorization: `Bearer ${token}` }

    const create = await request.post('/tasks', { headers, data: { title: 'buy milk' } })
    expect(create.status()).toBe(201)
    const task = await create.json()
    expect(task).toEqual({ id: expect.any(Number), title: 'buy milk', done: false })

    const read = await request.get(`/tasks/${task.id}`, { headers })
    expect(read.status()).toBe(200)
    expect(await read.json()).toEqual(task)

    // the API says it is saved, let's ask PostgreSQL itself
    const saved = await pool.query('SELECT title FROM tasks WHERE id = $1', [task.id])
    expect(saved.rows).toEqual([{ title: 'buy milk' }])

    const remove = await request.delete(`/tasks/${task.id}`, { headers })
    expect(remove.status()).toBe(204)

    const gone = await request.get(`/tasks/${task.id}`, { headers })
    expect(gone.status()).toBe(404)

    const deleted = await pool.query('SELECT 1 FROM tasks WHERE id = $1', [task.id])
    expect(deleted.rowCount).toBe(0)
})
