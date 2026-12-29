import { test, after } from 'node:test'
import assert from 'node:assert'

import { app } from './app.js'

const server = app.listen(0)
const base = `http://localhost:${server.address().port}`
const items = JSON.stringify([{ price: 10, quantity: 2 }])

after(() => server.close())

test('GET /quote answers a quote', async () => {
    const res = await fetch(`${base}/quote?items=${items}&weight=1&country=FR`)
    const body = await res.json()

    assert.strictEqual(res.status, 200)
    assert.strictEqual(body.label, 'Quote for 1 items')
    assert.strictEqual(body.all, 29)
})

test('GET /invoice answers an invoice', async () => {
    const res = await fetch(
        `${base}/invoice?items=${items}&weight=30&country=FR`,
    )
    const body = await res.json()

    assert.strictEqual(body.label, 'Invoice for 1 items')
    assert.strictEqual(body.delivery, 10)
})

test('GET /admin needs the token of the environment', async () => {
    process.env.ADMIN_TOKEN = 'secret'

    const good = await fetch(`${base}/admin?token=secret`)
    const bad = await fetch(`${base}/admin?token=nope`)

    assert.strictEqual(good.status, 200)
    assert.strictEqual(bad.status, 401)
})
