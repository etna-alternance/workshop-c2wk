// keyboard.mjs
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://localhost:5173'

const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(url)

for (let i = 1; i <= 4; i++) {
    await page.keyboard.press('Tab')

    const focused = await page.evaluate(() => {
        const element = document.activeElement
        return {
            tag: element.tagName.toLowerCase(),
            text: element.id || element.textContent.trim().slice(0, 20),
            outline: getComputedStyle(element).outlineStyle,
        }
    })
    console.log(i, focused)
}

// Tab to the third stop, then Enter: that is where our button should be
await page.reload()
for (let i = 1; i <= 3; i++) {
    await page.keyboard.press('Tab')
}
await page.keyboard.press('Enter')
console.log('message after Enter:', JSON.stringify(await page.textContent('#message')))

await page.reload()
await page.locator('.button, button').click()
console.log('message after a click:', JSON.stringify(await page.textContent('#message')))

await browser.close()
