# Cheat sheet for Accessibility

## Accessibility

### Preamble

Web accessibility means that a page can be used by everybody: someone who can't
use a mouse, someone who can't see the screen well, someone who reads the page
with a screen reader, or simply someone who is outside under the sun with a
phone. The reference is the [WCAG](https://www.w3.org/TR/WCAG22/) (Web Content
Accessibility Guidelines) of the W3C, a list of rules with 3 levels, A, AA and
AAA, and most laws and companies ask for AA.

A page made only with a mouse in mind locks those people out, and in several
countries the law asks for AA on public and shop websites. Nobody notices it
when they are not the one in trouble, so we will measure it: a tool gives a
score, and a keyboard test shows that nobody can even log in. The price of
the fix is low if it is done while writing the page, and high when it is
done after.

Most of the problems come from a few HTML habits: a `div` where a `button`
should be, an input without a label, a color chosen only because it is pretty.

In this workshop we will create a login page that is bad on purpose, audit it
with [Lighthouse](https://github.com/GoogleChrome/lighthouse) (it runs
[axe](https://github.com/dequelabs/axe-core) inside, the reference engine of
the field) to see its score and its violations, use it with the keyboard only,
then fix the contrast, the labels, the alt texts, the fake button, the `lang`,
the headings and the focus until the score is 100.

>[!NOTE]
>The screen reader is not part of this workshop.

### Workshop

Let's set up the Node.JS project in one block:

```shell
npm init -y
npm pkg set type=module
npm i -D vite@8.4.2
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` lets us use
`import` in our scripts, and Vite will serve the page we are about to write.

#### Define the bad page

At the top of the project let's create an `index.html` file, and read it
slowly because everything wrong is written here on purpose:

```html
<!doctype html>
<html>
<head>
    <meta charset="utf-8">
    <title>Page</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="stylesheet" href="style.css">
</head>
<body>
    <img src="logo.svg" width="48" height="48">
    <h1>Etna Shop</h1>
    <h3>Welcome back</h3>
    <p class="hint">Log in to follow your orders.</p>

    <form id="login">
        <input type="text" id="email" placeholder="Email">
        <input type="password" id="password" placeholder="Password">
        <div class="button" onclick="login()">Log in</div>
    </form>

    <p id="message"></p>

    <p>No account yet ? <a href="#signup">Click here</a></p>

    <script>
        function login() {
            document.getElementById('message').textContent = 'Welcome back !'
        }
    </script>
</body>
</html>
```

A logo, a title, a form with 2 inputs and a "button" that shows a message, and a
link. The logo, a small `logo.svg` file next to the page:

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="8" fill="#1a4fa3"/><text x="24" y="32" font-size="24" text-anchor="middle" fill="#fff" font-family="sans-serif">E</text></svg>
```

And the `style.css`, with pale colors and a rule that removes something we
will talk about later:

```css
body {
    font-family: sans-serif;
    max-width: 24rem;
    margin: 2rem auto;
    background: #ffffff;
    color: #333333;
}

*:focus {
    outline: none;
}

.hint {
    color: #bbbbbb;
}

input {
    display: block;
    width: 100%;
    margin-bottom: 1rem;
    padding: 0.5rem;
    border: 1px solid #cccccc;
}

.button {
    display: inline-block;
    padding: 0.5rem 1rem;
    background: #7fb2f0;
    color: #ffffff;
    cursor: pointer;
}

a {
    color: #99bbee;
}
```

Let's launch it:

```shell
npx vite --port 5173
```

Open `http://localhost:5173`, it looks like a normal login page, and with the
mouse it works: click on `Log in` and `Welcome back !` appears. That's exactly
why nobody sees the problem when you are not the one in trouble.

#### Audit with Lighthouse

Lighthouse is the tool that is inside the Chrome DevTools, open them with `F12`,
go to the `Lighthouse` tab, tick only `Accessibility` and click on
`Analyze page load`, you will have the score and the list. If you don't want to
click each time, there is a command line version:

```shell
npm i -D lighthouse@13.8.0
```

It drives a Chrome, so you need one. If Chrome or Chromium is already into your
machine you have nothing to do, otherwise we can ask Playwright to download its
own Chromium (it will be useful for the next tools too):

```shell
npm i -D playwright@1.65.2
npx playwright install chromium
```

>[!NOTE]
>Playwright puts it into `~/.cache/ms-playwright`, no `sudo` needed. The
>Chromium downloaded depends on the Playwright version, here `1.65.2` brings
>Chromium `159`.
>
>If Chromium doesn't start because of a missing library (`error while loading
>shared libraries`, on a fresh Linux VM), install them with
>`sudo npx playwright install-deps chromium`.

Lighthouse finds Chrome with the `CHROME_PATH` variable, so let's give it the
path of the Chromium of Playwright, and run the audit on our running page (into
another terminal, Vite is still running into the first one):

```shell
export CHROME_PATH=$(node -e "import('playwright').then(p => console.log(p.chromium.executablePath()))")

npx lighthouse http://localhost:5173 --only-categories=accessibility \
    --chrome-flags="--headless=new --no-sandbox" \
    --output=json --output-path=report.json --quiet
```

>[!TIP]
>Add `--view` without `--output=json` to open the nice HTML report, the same
>as the one of the DevTools.

The JSON file is way too long to read, so let's write a small `report.mjs` that
prints the score, the audits that failed and the elements guilty of it:

```js
// report.mjs
import { readFileSync } from 'node:fs'

const report = JSON.parse(readFileSync(process.argv[2] ?? 'report.json', 'utf8'))

console.log('Accessibility score:', Math.round(report.categories.accessibility.score * 100))

for (const audit of Object.values(report.audits)) {
    if (audit.score === 0) {
        console.log('-', audit.id, '|', audit.title)
        for (const item of audit.details?.items ?? []) {
            console.log('    ', item.node?.selector)
        }
    }
}
```

```shell
node report.mjs
```

```txt
Accessibility score: 66
- color-contrast | Background and foreground colors do not have a sufficient contrast ratio.
     body > p.hint
     body > form#login > div.button
     body > p > a
- heading-order | Heading elements are not in a sequentially-descending order
     body > h3
- html-has-lang | `<html>` element does not have a `[lang]` attribute
     html
- image-alt | Image elements do not have `[alt]` attributes
     body > img
- landmark-one-main | Document does not have a main landmark.
     html
```

66 out of 100, and 5 failures, each one with the element that is guilty. Let's
decrypt them:

- `color-contrast`: the text is too pale on its background (the hint, the
  "button" and the link).
- `heading-order`: we jump from `h1` to `h3`, a screen reader user navigates by
  headings and thinks something is missing.
- `html-has-lang`: the page doesn't say in which language it is written, so a
  screen reader doesn't know how to pronounce it.
- `image-alt`: the logo has no text alternative.
- `landmark-one-main`: no `main` element, the place where the real content of
  the page starts.

>[!WARNING]
>A score is not the goal: Lighthouse can only check what a machine can check.
>Our `Click here` link passes it, the rest, like a label that makes sense or a
>logical order, needs a human. A 100 doesn't mean that the page is accessible.

#### Use it with the keyboard only

Many people never touch a mouse: a broken wrist, a screen reader, a
switch device, or somebody who is just faster with the keyboard. The rules are
simple (see the [MDN page on keyboard accessibility](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility/HTML#keyboard_accessibility)).
`Tab` goes to the next thing you can interact with and `Shift+Tab` goes back,
`Enter` activates a link or a button and `Space` activates a button too, and
you must always see where the focus is.

Try it by yourself first: click on the page background, then press `Tab` and
`Enter`. To be sure of what really gets the focus, let's also drive a real
browser, a `keyboard.mjs` that presses `Tab` 4 times and prints the element
that has the focus, then goes to the third stop and presses `Enter`, and then
does the same with a mouse click:

```js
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
```

The locator `.button, button` matches our fake button now and the real one
after the fix, so the same file works both times.

```shell
node keyboard.mjs
```

```txt
1 { tag: 'input', text: 'email', outline: 'none' }
2 { tag: 'input', text: 'password', outline: 'none' }
3 { tag: 'a', text: 'Click here', outline: 'none' }
4 { tag: 'body', text: 'Etna Shop\n    Welcom', outline: 'none' }
message after Enter: ""
message after a click: "Welcome back !"
```

This is what a keyboard user lives. The focus goes email, password, then
straight to the link: the `Log in` "button" is skipped, a `div` is not
focusable and `Enter` does nothing on it. With the keyboard, nobody can log in,
the click works tho. The 4th `Tab` has left the page (the focus is back on the
`body`, in a real browser it goes to the address bar).

Also, `outline: 'none'` is on every stop: our `*:focus { outline: none; }`
removes the ring that shows where we are, so the keyboard user is blind.

#### Fix the contrast

The WCAG rule [1.4.3](https://www.w3.org/TR/WCAG22/#contrast-minimum) asks for
a contrast ratio of at least `4.5:1` between a text and its background (`3:1`
for a large text). Our pale colors are far from it:

- `.hint`, `#bbbbbb` on white: `1.92:1`.
- the "button", white on `#7fb2f0`: `2.2:1`.
- the link, `#99bbee` on white: `1.96:1`.

You don't have to compute it, the DevTools give the ratio when you inspect the
color of a text, and the [WebAIM contrast checker](https://webaim.org/resources/contrastchecker/)
does it too. Let's take darker colors, in the `style.css`:

```css
.hint {
    color: #595959;
}

a {
    color: #1a4fa3;
}
```

That's `7:1` for the hint and `7.8:1` for the link. The button will be done in
a moment, with its own color, `#1a4fa3` with a white text (`7.8:1`).

#### Fix the fake button

A `div` is a box and nothing else, the browser doesn't give it the focus, nor
the `Enter` key, nor the role "button" for the tools. We could patch it with
`tabindex`, `role` and a `keydown` listener, tho the [MDN](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility/HTML#building_keyboard_accessibility_back_in)
says it clearly: use the real element, it brings all of that for free.

So the `div` becomes a `button`, into a form a `button` is a `submit` button,
so the script now listens to the `submit` of the form (and no more `onclick`),
that way the click and the `Enter` key do the same thing:

```html
        <button type="submit">Log in</button>
```

```js
        document.getElementById('login').addEventListener('submit', (event) => {
            event.preventDefault()
            document.getElementById('message').textContent = 'Welcome back !'
        })
```

The `.button` rule of the `style.css` becomes a `button` one, the `border: none`
and `font-size: 1rem` are there because a real `button` brings its own style:

```css
button {
    padding: 0.5rem 1rem;
    border: none;
    background: #1a4fa3;
    color: #ffffff;
    font-size: 1rem;
    cursor: pointer;
}
```

#### Fix the labels

Our inputs have only a `placeholder`, and the tools let it pass because a
placeholder is accepted as a name. It's still wrong: it disappears when you
type, and its color is pale by default (WCAG
[3.3.2](https://www.w3.org/TR/WCAG22/#labels-or-instructions) asks for labels
or instructions). A `label` linked to its input with `for` stays visible, and
a click on it gives the focus to the input, which is a bigger click target.
Let's also give the right `type` and `autocomplete` ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/label)),
so the browser and the password managers know what the field is:

```html
        <form id="login">
            <label for="email">Email</label>
            <input type="email" id="email" autocomplete="email">

            <label for="password">Password</label>
            <input type="password" id="password" autocomplete="current-password">

            <button type="submit">Log in</button>
        </form>
```

And a little style for them, the border of the input also gets darker, the
WCAG [1.4.11](https://www.w3.org/TR/WCAG22/#non-text-contrast) asks `3:1` for the
borders of the controls:

```css
label {
    display: block;
    margin-bottom: 0.25rem;
}

input {
    display: block;
    width: 100%;
    margin-bottom: 1rem;
    padding: 0.5rem;
    border: 1px solid #767676;
}
```

#### Fix the alt text and the link

The `alt` is what is read, or shown if the image doesn't load
([MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/img#alt)).
Two cases: an image that brings information needs a sentence, and a purely
decorative one needs an empty `alt=""` so the screen readers skip it (without
any `alt` they read the file name). Our logo just repeats the `h1` next to it,
so it is decorative:

```html
        <img src="logo.svg" alt="" width="48" height="48">
```

The link `Click here` is the same kind of problem, tools say nothing, but
screen reader users often list all the links of a page, and a list of `click
here` means nothing (WCAG [2.4.4](https://www.w3.org/TR/WCAG22/#link-purpose-in-context)).
The text of a link must say where it goes:

```html
        <p>No account yet ? <a href="#signup">Create an account</a></p>
```

#### Fix the language, the headings and the landmark

The `lang` attribute ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/lang),
WCAG [3.1.1](https://www.w3.org/TR/WCAG22/#language-of-page)) on the `html` tag
tells the language of the page, to the screen readers and to the browser
translation:

```html
<html lang="en">
```

The headings are an outline of the page, one level after the other, never
skipping one: `h1`, then `h2`. We don't choose a `h3` because the text is
smaller, the size is the job of the CSS.

```html
        <h1>Etna Shop</h1>
        <h2>Welcome back</h2>
```

And the `main` element ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/main))
around the content of the page, so we can jump directly to it. While we are
here, the `title` `Page` says nothing about the page and it is the first thing
a screen reader reads (WCAG [2.4.2](https://www.w3.org/TR/WCAG22/#page-titled)),
let's change it too.

Here is the whole `index.html` after the fixes of this step and the previous
ones, you can copy it to be back on track:

```html
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Etna Shop - Log in</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="stylesheet" href="style.css">
</head>
<body>
    <main>
        <img src="logo.svg" alt="" width="48" height="48">
        <h1>Etna Shop</h1>
        <h2>Welcome back</h2>
        <p class="hint">Log in to follow your orders.</p>

        <form id="login">
            <label for="email">Email</label>
            <input type="email" id="email" autocomplete="email">

            <label for="password">Password</label>
            <input type="password" id="password" autocomplete="current-password">

            <button type="submit">Log in</button>
        </form>

        <p id="message"></p>

        <p>No account yet ? <a href="#signup">Create an account</a></p>
    </main>

    <script>
        document.getElementById('login').addEventListener('submit', (event) => {
            event.preventDefault()
            document.getElementById('message').textContent = 'Welcome back !'
        })
    </script>
</body>
</html>
```

#### Fix the focus

The focus ring is the only thing that tells a keyboard user where they are
(WCAG [2.4.7](https://www.w3.org/TR/WCAG22/#focus-visible)). The fix is the
easiest one of the workshop: delete the rule, the browser has a default ring.

```css
*:focus {
    outline: none;
}
```

If you want a ring that fits your design, don't remove it, replace it by
another one with `:focus-visible` ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/:focus-visible)),
for example `outline: 3px solid #1a4fa3; outline-offset: 2px;`.

#### Audit again

Vite reloads the page by itself, so we can run the 2 tools again, Lighthouse
first (in the same terminal as before, the one with `CHROME_PATH`):

```shell
npx lighthouse http://localhost:5173 --only-categories=accessibility \
    --chrome-flags="--headless=new --no-sandbox" \
    --output=json --output-path=report.json --quiet

node report.mjs
```

```txt
Accessibility score: 100
```

And the keyboard:

```shell
node keyboard.mjs
```

```txt
1 { tag: 'input', text: 'email', outline: 'auto' }
2 { tag: 'input', text: 'password', outline: 'auto' }
3 { tag: 'button', text: 'Log in', outline: 'auto' }
4 { tag: 'a', text: 'Create an account', outline: 'auto' }
message after Enter: "Welcome back !"
message after a click: "Welcome back !"
```

From 66 to 100, and the focus goes through the 4 things of the page, the
button works with `Enter`, and shows a ring (`outline: 'auto'`).
