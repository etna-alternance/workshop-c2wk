// tests/ui.spec.js
import { test, expect } from '@playwright/test'

test('login on the page and add a task', async ({ page, request }) => {
    await request.post('/register', { data: { username: 'dave', password: 'secret' } })

    await page.goto('/')
    await page.getByPlaceholder('username').fill('dave')
    await page.getByPlaceholder('password').fill('secret')
    await page.getByRole('button', { name: 'Login' }).click()

    await page.getByPlaceholder('new task').fill('write the workshop')
    await page.getByRole('button', { name: 'Add' }).click()

    await expect(page.getByRole('listitem')).toHaveText('write the workshop')
})
