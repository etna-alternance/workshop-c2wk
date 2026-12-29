// counter.test.js
// @vitest-environment jsdom

import { expect, test } from 'vitest'

import { setupCounter } from './counter.js'

test('the counter starts at 0', () => {
    const button = document.createElement('button')

    setupCounter(button)

    expect(button.textContent).toBe('count is 0')
})

test('a click adds 1', () => {
    const button = document.createElement('button')

    setupCounter(button)
    button.click()
    button.click()

    expect(button.textContent).toBe('count is 2')
})
