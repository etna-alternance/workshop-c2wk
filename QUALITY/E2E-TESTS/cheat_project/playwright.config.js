// playwright.config.js
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
    testDir: './tests',
    globalSetup: './global-setup.js',
    workers: 1,
    reporter: [['list'], ['html', { open: 'never' }]],
    use: {
        baseURL: process.env.BASE_URL || 'http://localhost:8080',
        trace: 'on-first-retry',
    },
    projects: [
        { name: 'api', testMatch: 'api.spec.js' },
        { name: 'chromium', testMatch: 'ui.spec.js', use: { ...devices['Desktop Chrome'] } },
        { name: 'firefox', testMatch: 'ui.spec.js', use: { ...devices['Desktop Firefox'] } },
    ],
})
