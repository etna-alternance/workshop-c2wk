# Cheat sheet for front Unit tests

## Vitest

### Preamble

[Vitest](https://vitest.dev/) is a test runner for JavaScript, built on top of
[Vite](https://vite.dev/), the tool that serves and builds a lot of fronts
today.

The idea is the same as in the Unit tests workshop (a `test` with a name, and
something that checks the answer), tho the code of a front lives into a
browser: it uses `document`, it reacts to clicks, and it calls an API with
`fetch`. Our tests run into Node.JS, without a browser and without the API, so
we will have to fake both.

In this workshop we will create a page with a counter served by Vite, test the
counter with Vitest into a fake browser (`jsdom`), then test a list of users
that comes from an API without launching any API, and find thanks to a test a
bug that lets anyone put HTML into our page.

### Workshop

Initialize the Node.JS project creating the `package.json`:

```shell
npm init -y
npm pkg set type=module
```

#### Define the page

We need a front to test, so let's install Vite, it will serve our page:

```shell
npm i -D vite
```

At the top of the project let's create an `index.html` file:

```html
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Workshop unit tests front</title>
</head>
<body>
    <button id="counter"></button>

    <script type="module">
        import { setupCounter } from './counter.js'

        setupCounter(document.getElementById('counter'))
    </script>
</body>
</html>
```

A page with only one button, and a script that gives this button to the
`setupCounter` function, so let's create a `counter.js` file next to it:

```js
// counter.js
export const setupCounter = (element) => {
    let count = 0

    const render = () => {
        element.textContent = `count is ${count}`
    }

    element.addEventListener('click', () => {
        count++
        render()
    })

    render()
}
```

We've defined here a `count` that starts at `0`, a `render` function that
writes it into the button, and we tell the button that each `click` adds `1`
and writes it again. The last `render()` is the first display, before any
click.

Now you can launch your front !

```shell
npx vite
```

```txt
  VITE v8.3.8  ready in 227 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: use --host to expose
```

Open http://localhost:5173 into your browser, the button says `count is 0`,
and each click adds `1`. We will not overexplain Vite, the interesting part is
that Vitest is built on it, so it reads our files the same way. You can stop it
with `CTRL+C`.

#### Install Vitest

Let's look into the [Getting Started of Vitest](https://vitest.dev/guide/),
into the "Adding Vitest to Your Project" part you can see:

>```bash
>npm install -D vitest
>```
>
>https://vitest.dev/guide/#adding-vitest-to-your-project

And a bit lower, how to launch it:

> Next, in order to execute the test, add the following section to your
> `package.json`:
>
>```json
>{
>  "scripts": {
>    "test": "vitest"
>  }
>}
>```
>
>https://vitest.dev/guide/#writing-tests

From there we know everything, so let's install it and replace the `test`
script that npm gave us:

```shell
npm i -D vitest
npm pkg set scripts.test="vitest"
```

>[!NOTE]
>Same as the test runner of Node.JS, Vitest finds the tests alone, by
>default the file names must contain `.test.` or `.spec.`.

#### Test the counter

Let's create a `counter.test.js` file next to the `counter.js`, with a first
test: a new counter must say `count is 0`:

```js
// counter.test.js
import { expect, test } from 'vitest'

import { setupCounter } from './counter.js'

test('the counter starts at 0', () => {
    const button = document.createElement('button')

    setupCounter(button)

    expect(button.textContent).toBe('count is 0')
})
```

We create a button into the code, without any page, we give it to our
function and we check its text. `expect(a).toBe(b)` is the Vitest way to write
our old `assert.strictEqual(a, b)`. Launch it:

```shell
npm test
```

```txt
 DEV  v5.1.1 /home/etna/unit-test-front

 ❯ counter.test.js (1 test | 1 failed) 6ms
   × the counter starts at 0 5ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  counter.test.js > the counter starts at 0
ReferenceError: document is not defined
 ❯ counter.test.js:7:20
      5|
      6| test('the counter starts at 0', () => {
      7|     const button = document.createElement('button')
       |                    ^
      8|
      9|     setupCounter(button)

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  10:40:00
   Duration  297ms (transform 50%, import 28%, tests 12%, worker 10%)

 FAIL  Tests failed. Watching for file changes...
       press h to show help, press q to quit
```

Keep your calm, the error is not into our counter, it's into the line 7 of the
test: `document is not defined`. The `document` is given by the browser, and
here we are into Node.JS, there is no page, no `document`, no button.

So, how can we have a browser without a browser ? Let's scrap the doc:
- https://vitest.dev/guide/environment

> By default, you can use these environments:
>
> - `node` is default environment
> - `jsdom` emulates browser environment by providing Browser API, uses
>   [`jsdom`](https://github.com/jsdom/jsdom) package
>
> https://vitest.dev/guide/environment

`jsdom` is a fake browser written in JavaScript, it has a `document`, the
elements, the events... but no screen. A bit lower into the same page we can
find how to use it for one file:

> Control comments are comments that start with `@vitest-environment` and are
> followed by the environment name:
>
>```ts
>// @vitest-environment jsdom
>```
>
> https://vitest.dev/guide/environment#environments-for-specific-files

With this in mind, let's install the package from a second terminal (`npm test`
is still launched into the first one):

```shell
npm i -D jsdom
```

>[!NOTE]
>`npm` may print `EBADENGINE` if your Node.JS is a bit old, it's only a warning.

And put the comment at the top of the `counter.test.js`:

```js
// counter.test.js
// @vitest-environment jsdom

import { expect, test } from 'vitest'

import { setupCounter } from './counter.js'

test('the counter starts at 0', () => {
    const button = document.createElement('button')

    setupCounter(button)

    expect(button.textContent).toBe('count is 0')
})
```

You don't even have to launch it again: `npm test` is still open, it's the
watch mode, Vitest relaunches the tests each time you save a file.

```txt
 ✓ counter.test.js (1 test) 6ms
   ✓ the counter starts at 0 4ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  10:31:56
   Duration  1.01s (environment 93%, transform 4%, import 2%, tests 1%, worker 1%)

 PASS  Waiting for file changes...
       press h to show help, press q to quit
```

>[!NOTE]
>The comment works for one file. If all your tests need a browser, you can put
>the environment into a `vite.config.js` instead:
>
>```js
>import { defineConfig } from 'vitest/config'
>
>export default defineConfig({
>    test: { environment: 'jsdom' },
>})
>```
>
> See more here: https://vitest.dev/config/environment

#### Test a click

Now the interesting part of a front, what happens when the user clicks. At the
end of the `counter.test.js`:

```js
test('a click adds 1', () => {
    const button = document.createElement('button')

    setupCounter(button)
    button.click()
    button.click()

    expect(button.textContent).toBe('count is 2')
})
```

`button.click()` does the same thing as your mouse: it sends a `click` event to
the button, and our `addEventListener` receives it. 2 clicks, `count is 2`,
the 2 tests are green.

Let's check that this test is able to fail, replace the `count++` by
`count += 2` into the `counter.js` and save:

```txt
 FAIL  counter.test.js > a click adds 1
AssertionError: expected 'count is 4' to be 'count is 2' // Object.is equality

Expected: "count is 2"
Received: "count is 4"

 ❯ counter.test.js:23:32
     21|     button.click()
     22|
     23|     expect(button.textContent).toBe('count is 2')
       |                                ^
```

What we expected, what we received, and the line. Put the `count++` back.

#### Test a call to the API

A front almost always shows data that comes from an API, so let's create a
`users.js` file that reads the users from `http://localhost:8080/users` and
puts them into a list:

```js
// users.js
export const showUsers = async (element) => {
    const res = await fetch('http://localhost:8080/users')
    const users = await res.json()

    element.innerHTML = users.map((user) => `<li>${user.name}</li>`).join('')
}
```

For each user we write a `<li>` with its name, and we put all of them into the
element. And its test, into a `users.test.js` file:

```js
// users.test.js
// @vitest-environment jsdom

import { expect, test } from 'vitest'

import { showUsers } from './users.js'

test('the users are shown', async () => {
    const list = document.createElement('ul')

    await showUsers(list)

    expect(list.children.length).toBe(2)
    expect(list.children[0].textContent).toBe('jean')
})
```

```txt
 FAIL  users.test.js > the users are shown
TypeError: fetch failed
 ❯ showUsers users.js:3:17
      1| // users.js
      2| export const showUsers = async (element) => {
      3|     const res = await fetch('http://localhost:8080/users')
       |                 ^
      4|     const users = await res.json()
      5|
 ❯ users.test.js:11:5

Caused by: Error: connect ECONNREFUSED 127.0.0.1:8080
```

Let's decrypt it: `fetch failed` because of `ECONNREFUSED 127.0.0.1:8080`,
our test really tried to call an API on the port `8080`, and nobody is there.

And even if the API was launched, we don't want it: it can be down, slow, and
its users change every day. Same as the bank into the Unit tests workshop, a
unit test only tests our code, so we have to give a fake `fetch` to our
function.

The first idea is to do it by hand, `fetch` is only a global function, so
let's replace it at the beginning of the test:

```js
test('the users are shown', async () => {
    globalThis.fetch = async () => Response.json([
        { name: 'jean' },
        { name: 'marc' },
    ])

    const list = document.createElement('ul')

    await showUsers(list)

    expect(list.children.length).toBe(2)
    expect(list.children[0].textContent).toBe('jean')
})
```

Our fake `fetch` answers directly a `Response` with 2 users into its JSON, the
same object that a real `fetch` gives. Save, it's green.

It works, tho we have no idea of what our function asked: it can call the
wrong url, or call it 3 times, our fake answers anyway. Vitest has a `vi`
object for that, let's look into the
[Mocking Globals](https://vitest.dev/guide/mocking/globals) page:

> You can mock global variables that are not present with `jsdom` or `node`
> by using [`vi.stubGlobal`](https://vitest.dev/api/vi#vi-stubglobal) helper.
> It will put the value of the global variable into a `globalThis` object.
>
> https://vitest.dev/guide/mocking/globals

So we create our fake with `vi.fn`, the same idea as the `mock.fn` of Node.JS,
and we put it in place of `fetch` with `vi.stubGlobal`. Here is the whole
`users.test.js`:

```js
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
```

The new line is `expect(fetch).toHaveBeenCalledWith(...)`, our fake remembers
how it was called, so we can check the url. Let's try it, replace `/users` by
`/user` into the `users.js` and save:

```txt
 FAIL  users.test.js > the users are shown
AssertionError: expected "vi.fn()" to be called with arguments: [ 'http://localhost:8080/users' ]

Received:

  1st vi.fn() call:

  [
-   "http://localhost:8080/users",
+   "http://localhost:8080/user",
  ]


Number of calls: 1
```

Our version by hand would have stayed green here. Put the `/users` back.

>[!NOTE]
>Vitest doesn't put the real `fetch` back after the test, the doc says it:
>
>> By default, Vitest does not reset these globals, but you can turn on the
>> `unstubGlobals` option in your config to restore the original values after
>> each test or call `vi.unstubAllGlobals()` manually.
>
>Here each test puts its own fake, so it's not a problem.

#### Find a bug

Until now we tested names like `jean`, tho a name comes from the API, so from
another user, and they can write whatever they want into it. Let's add a test
with a name that is also HTML, at the end of the `users.test.js`:

```js
test('a name is shown as text, not as HTML', async () => {
    const name = '<img src=x onerror=alert("hacked")>'

    vi.stubGlobal('fetch', vi.fn(async () => Response.json([
        { name },
    ])))

    const list = document.createElement('ul')

    await showUsers(list)

    expect(list.children[0].textContent).toBe(name)
})
```

```txt
 FAIL  users.test.js > a name is shown as text, not as HTML
AssertionError: expected '' to be '<img src=x onerror=alert("hacked")>' // Object.is equality

- Expected
+ Received

- <img src=x onerror=alert("hacked")>

 ❯ users.test.js:35:42
     33|     await showUsers(list)
     34|
     35|     expect(list.children[0].textContent).toBe(name)
       |                                          ^
```

We expected the name as text, and we received `''`, an empty text. Our
`innerHTML` read the name as HTML and created a real `<img>`. The image `x`
doesn't exist, so the `onerror` is launched, and into a real browser (I tried
it with Firefox) an `alert` with `hacked` pops on the page. Here it's only an
`alert`, but it can be any code, like a code that sends your session to
someone else.

>[!NOTE]
>This attack has a name, the Cross-Site Scripting (XSS).
>
>See more here: https://owasp.org/www-community/attacks/xss/

**NEVER** put a data that comes from outside into `innerHTML`. So let's fix
it, we create each `<li>` ourselves and we put the name with `textContent`,
that only writes text:

```js
// users.js
export const showUsers = async (element) => {
    const res = await fetch('http://localhost:8080/users')
    const users = await res.json()

    for (const user of users) {
        const li = document.createElement('li')
        li.textContent = user.name

        element.append(li)
    }
}
```

Save, and the 2 tests of this file are green (Vitest only relaunches the tests
that use the saved file):

```txt
 ✓ users.test.js (2 tests) 15ms
   ✓ the users are shown 5ms
   ✓ a name is shown as text, not as HTML 0ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  10:33:49
   Duration  854ms (environment 92%, transform 3%, import 2%, tests 2%, worker 1%)

 PASS  Waiting for file changes...
       press h to show help, press q to quit
```

And from now, if someone puts back an `innerHTML` because it's shorter, the
test will tell them.

#### Launch once

The watch mode is for us, while we code. Before pushing, or into a CI, we want
the tests launched one time with an answer, it's the `run` command. Leave the
watch mode with `q`, and if everything is green, just launch it !

```shell
npx vitest run
```
