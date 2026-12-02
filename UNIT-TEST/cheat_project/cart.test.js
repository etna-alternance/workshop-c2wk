import { test, mock } from 'node:test'
import assert from 'node:assert'

import { total, checkout } from './cart.js'

test('total of 2 items', () => {
    assert.strictEqual(total([
        { price: 10, quantity: 2 },
        { price: 5, quantity: 1 },
    ]), 25)
})

test('total of an empty cart is 0', () => {
    assert.strictEqual(total([]), 0)
})

test('total of 3 items at 0.1', () => {
    assert.strictEqual(total([
        { price: 0.1, quantity: 3 },
    ]), 0.3)
})

test('a negative quantity is refused', () => {
    assert.throws(() => {
        total([
            { price: 10, quantity: -1 },
        ])
    })
})

test('checkout pays the total', async () => {
    const pay = mock.fn()

    const result = await checkout([
        { price: 10, quantity: 2 },
        { price: 5, quantity: 1 },
    ], pay)

    assert.deepStrictEqual(result, { paid: 25 })
    assert.strictEqual(pay.mock.callCount(), 1)
    assert.deepStrictEqual(pay.mock.calls[0].arguments, [25])
})

test('checkout refuses an empty cart', async () => {
    const pay = mock.fn()

    await assert.rejects(checkout([], pay))

    assert.strictEqual(pay.mock.callCount(), 0)
})
