import { test } from 'node:test'
import assert from 'node:assert'

import { total } from './cart.js'

test('total of 2 items', () => {
    assert.strictEqual(
        total([
            { price: 10, quantity: 2 },
            { price: 5, quantity: 1 },
        ]),
        25,
    )
})

test('a negative quantity is refused', () => {
    assert.throws(() => {
        total([{ price: 10, quantity: -1 }])
    })
})
