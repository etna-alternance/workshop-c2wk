import { test } from 'node:test'
import assert from 'node:assert'

import { shipping } from './shipping.js'

test('a light parcel', () => {
    assert.strictEqual(shipping(2, 'FR', false), 5)
    assert.strictEqual(shipping(2, 'FR', true), 15)
    assert.strictEqual(shipping(2, 'US', false), 20)
})

test('a heavy parcel costs twice', () => {
    assert.strictEqual(shipping(30, 'FR', false), 10)
})

test('no weight, no shipping', () => {
    assert.strictEqual(shipping(0, 'FR', false), 0)
    assert.strictEqual(shipping(NaN, 'FR', false), 0)
})
