// users.test.js
// @vitest-environment jsdom

import { expect, test, vi } from 'vitest'

import { showUsers } from './users.js'

test('the users are shown', async () => {
    const fetch = vi.fn(async () => Response.json([
        { name: 'jean' },
        { name: 'marc' },
    ]))
    vi.stubGlobal('fetch', fetch)

    const list = document.createElement('ul')

    await showUsers(list)

    expect(fetch).toHaveBeenCalledWith('http://localhost:8080/users')
    expect(list.children.length).toBe(2)
    expect(list.children[0].textContent).toBe('jean')
})

test('a name is shown as text, not as HTML', async () => {
    const name = '<img src=x onerror=alert("hacked")>'

    vi.stubGlobal('fetch', vi.fn(async () => Response.json([
        { name },
    ])))

    const list = document.createElement('ul')

    await showUsers(list)

    expect(list.children[0].textContent).toBe(name)
})
