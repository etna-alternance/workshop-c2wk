# Cheat sheet for E2E tests

## Playwright

### Preamble

An end-to-end test (E2E) checks the whole chain of a project, from the first
thing that a user touches to the last thing that stores the data, with nothing
faked in the middle.

Compared to the Unit tests workshop, where we were faking the payment and the
API, here we do the opposite: a real HTTP client talks to a real
[Express](https://expressjs.com/) API, that talks to a real
[PostgreSQL](https://www.postgresql.org/). So why not stay with unit tests ?
Because every piece can be green alone and the chain broken: a field renamed
into the front that the API refuses, a query on a column that does not exist, a
route that answers `201` and forgets to save. Only a test that goes through
all the links can see it, and it's the closest thing to what your user does.
The price is that it's slower than a unit test, it needs the whole project
launched (here a database too), and the data is shared between the tests, so
a bad run can break the next one, we will meet that.

[Playwright](https://playwright.dev/) is the tool of Microsoft to write those
tests. It can send HTTP requests by itself (we will use that to test the API)
and drive real browsers (Chromium, Firefox, WebKit) to test a page.

In this workshop we will create a small API of tasks (users, login, tasks) with
its PostgreSQL in Docker, test the whole scenario "register, login, create a
task, read it, delete it" and check into PostgreSQL itself that the data is
there, see why a test needs a clean database and how to get one, test a front
page into Chromium and Firefox, and investigate a broken test with the HTML
report and the trace viewer.

### Workshop

Initialize the Node.JS project and install what our chain uses:

```shell
mkdir e2e-test && cd e2e-test
npm init -y
npm pkg set type=module
npm i express pg jsonwebtoken
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` lets us use
`import`, and we install `express` for the API, `pg` to talk to PostgreSQL and
`jsonwebtoken` for the login token.

>[!WARNING]
>The folder name is the name of the package, so avoid special characters in it
>(a `+` makes `npm init -y` fail with `Invalid name`).

#### Define the API

We need a chain to test. First the database, let's create a `db.js` file, it
opens the connection and creates our two tables if they are not there yet:

```js
// db.js
import pg from 'pg'

export const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL || 'postgres://etna-admin:etna-password@localhost:5432/tasks',
})

// Creates the tables if they are not there yet
export const initDb = async () => {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tasks (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id),
            title TEXT NOT NULL,
            done BOOLEAN NOT NULL DEFAULT false
        );
    `)
}
```

We've defined here a `users` table (the `UNIQUE` is what will refuse a second
`alice`) and a `tasks` table, each task belongs to a user. The default
connection string is the one of the PostgreSQL that we are going to launch on
our machine, and `DATABASE_URL` lets us change it later.

Now the API, let's create a `server.js` file with a route for each step of our
scenario:

```js
// server.js
import express from 'express'
import jwt from 'jsonwebtoken'

import { pool, initDb } from './db.js'

const app = express()
const port = process.env.PORT || 8080
const secret = process.env.JWT_SECRET || 'etna-secret'

app.use(express.json())

// Reads the token of the Authorization header and puts the user id into req.userId
const auth = (req, res, next) => {
    try {
        const token = req.headers.authorization?.replace('Bearer ', '')
        req.userId = jwt.verify(token, secret).id
        next()
    } catch {
        res.sendStatus(401)
    }
}

app.post('/register', async (req, res) => {
    if (!req.body?.username || !req.body?.password)
        return res.sendStatus(400)

    try {
        await pool.query('INSERT INTO users (username, password) VALUES ($1, $2)',
            [req.body.username, req.body.password])
    } catch (error) {
        return res.sendStatus(error.code === '23505' ? 409 : 500)
    }

    return res.sendStatus(201)
})

app.post('/login', async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM users WHERE username = $1', [req.body?.username])
    const user = rows[0]
    if (!user || user.password !== req.body.password)
        return res.sendStatus(401)

    return res.status(200).json({ token: jwt.sign({ id: user.id }, secret) })
})

app.get('/tasks', auth, async (req, res) => {
    const { rows } = await pool.query('SELECT id, title, done FROM tasks WHERE user_id = $1 ORDER BY id', [req.userId])
    return res.status(200).json(rows)
})

app.post('/tasks', auth, async (req, res) => {
    if (!req.body?.title)
        return res.sendStatus(400)

    const { rows } = await pool.query('INSERT INTO tasks (user_id, title) VALUES ($1, $2) RETURNING id, title, done',
        [req.userId, req.body.title])
    return res.status(201).json(rows[0])
})

app.get('/tasks/:id', auth, async (req, res) => {
    const { rows } = await pool.query('SELECT id, title, done FROM tasks WHERE id = $1 AND user_id = $2',
        [req.params.id, req.userId])
    if (!rows[0])
        return res.sendStatus(404)

    return res.status(200).json(rows[0])
})

app.delete('/tasks/:id', auth, async (req, res) => {
    const { rowCount } = await pool.query('DELETE FROM tasks WHERE id = $1 AND user_id = $2',
        [req.params.id, req.userId])

    return res.sendStatus(rowCount ? 204 : 404)
})

await initDb()

app.listen(port, () => {
    console.log('server started on port', port)
})
```

It's a long file but nothing new if you did the JWT workshop: `/register` and
`/login` give us a token, and the `auth` middleware puts the owner of the token
into `req.userId`, so that every query of `/tasks` is filtered with
`user_id` and nobody sees the tasks of someone else. Every route answers with a
status code, those are what we are going to check.

>[!WARNING]
>The passwords are stored as they are to keep this API short, **NEVER** do it
>outside of a test project (hash them, like in the JWT workshop).

#### Launch the chain

The API and PostgreSQL run into Docker, so let's create a `Dockerfile` for the
API:

```dockerfile
# Dockerfile
FROM node:26-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY db.js server.js ./

EXPOSE 8080

CMD ["node", "server.js"]
```

Then a `compose.yml` with the two services:

```yaml
# compose.yml
services:
  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_USER: etna-admin
      POSTGRES_PASSWORD: etna-password
      POSTGRES_DB: tasks
    ports:
      - "127.0.0.1:5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U etna-admin -d tasks"]
      interval: 2s
      timeout: 3s
      retries: 15

  api:
    build: .
    environment:
      DATABASE_URL: postgres://etna-admin:etna-password@db:5432/tasks
    ports:
      - "8080:8080"
    depends_on:
      db:
        condition: service_healthy

volumes:
  pgdata:
```

The `db` service is the [postgres image](https://hub.docker.com/_/postgres)
with the user, the password and the database that we want, and a named volume
(since PostgreSQL 18 the image keeps its data in a versioned folder under
`/var/lib/postgresql`, so this is the folder that we mount). The `healthcheck`
runs `pg_isready` and the `api` waits for it with `depends_on`, PostgreSQL needs
a few seconds before it accepts connections and we don't want the API to crash
because it was faster.

We publish `5432` too, it's not needed by the API, but our tests will connect to
PostgreSQL from the host (`127.0.0.1` = only from our machine, not from the
whole network).

Let's create a `.dockerignore` file so the image doesn't take our modules, then
launch:

```shell
printf 'node_modules\ntest-results\nplaywright-report\n' > .dockerignore
docker compose up -d --build
```

#### Install Playwright

Playwright has its own init command, `npm init playwright@latest`. It asks a
few questions (language, name of the tests folder, a GitHub Actions file, the
browsers to download), you can answer what you want, tho to stay on the same
track let's give the answers into the command, we want `JavaScript`,
`chromium` and `firefox`, and no example test:

```shell
npm init playwright@latest -- --quiet --lang=js --browser=chromium --browser=firefox --no-examples
```

It downloaded `@playwright/test`, the two browsers, and wrote a
`playwright.config.js` for us (the end of the output talks about an example
test, we didn't ask for it so there is none).

>[!WARNING]
>On a Linux without a desktop (a VM, WSL), the browsers can miss some system
>libraries: `Host system is missing dependencies to run browsers`. Install them
>with `sudo npx playwright install-deps chromium firefox`.

Let's look into the `playwright.config.js`:

```js
import { defineConfig, devices } from '@playwright/test';

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */

/**
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: './tests',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  ...
```

It's 81 lines long, but keep your calm, most of it is comments. Way too much
text, let's remove the comments and what we don't need, and write it with our
4 spaces:

```js
// playwright.config.js
import { defineConfig } from '@playwright/test'

export default defineConfig({
    testDir: './tests',
    workers: 1,
    reporter: [['list'], ['html', { open: 'never' }]],
    use: {
        baseURL: process.env.BASE_URL || 'http://localhost:8080',
    },
})
```

Much more simple to read, so here the lines:

`testDir` is where Playwright looks for the `*.spec.js` files.

`workers: 1`, by default Playwright runs the test files in parallel, but all
our tests share one database, so one at a time is simpler.

`reporter`, the `list` prints one line per test into the terminal, and the
`html` writes a report that we will open later (`open: 'never'` because by
default it opens a browser when a test fails).

`baseURL` is the address of our API, so we can write `/register` instead of
the whole URL in the tests.

We removed the `projects` (the browsers), we will not need them until the
front page.

#### First test

Let's create a `tests/api.spec.js` file with the whole scenario, using the
`request` fixture of Playwright (a tool that it gives to each test), an HTTP
client already configured with our `baseURL`:

```js
// tests/api.spec.js
import { test, expect } from '@playwright/test'

import { pool } from '../db.js'

test('register, login, create, read back and delete a task', async ({ request }) => {
    const user = { username: 'alice', password: 'wonderland' }

    const register = await request.post('/register', { data: user })
    expect(register.status()).toBe(201)

    const login = await request.post('/login', { data: user })
    expect(login.status()).toBe(200)
    const { token } = await login.json()
    const headers = { Authorization: `Bearer ${token}` }

    const create = await request.post('/tasks', { headers, data: { title: 'buy milk' } })
    expect(create.status()).toBe(201)
    const task = await create.json()
    expect(task).toEqual({ id: expect.any(Number), title: 'buy milk', done: false })

    const read = await request.get(`/tasks/${task.id}`, { headers })
    expect(read.status()).toBe(200)
    expect(await read.json()).toEqual(task)

    // the API says it is saved, let's ask PostgreSQL itself
    const saved = await pool.query('SELECT title FROM tasks WHERE id = $1', [task.id])
    expect(saved.rows).toEqual([{ title: 'buy milk' }])

    const remove = await request.delete(`/tasks/${task.id}`, { headers })
    expect(remove.status()).toBe(204)

    const gone = await request.get(`/tasks/${task.id}`, { headers })
    expect(gone.status()).toBe(404)

    const deleted = await pool.query('SELECT 1 FROM tasks WHERE id = $1', [task.id])
    expect(deleted.rowCount).toBe(0)
})
```

The interesting part is that this test follows the user from the start to
the end and checks the status code and the body of each answer. The two
`pool.query` are the part that makes it an E2E test: an API can answer `201`
and have forgotten to save, or answer `204` and have deleted nothing, so we ask
PostgreSQL directly (the same `db.js` as the API, with the same default
connection string) that the row is really there, and later really gone.

Now launch it:

```shell
npx playwright test
```

```txt
Running 1 test using 1 worker

  ✓  1 tests/api.spec.js:6:1 › register, login, create, read back and delete a task (94ms)

  1 passed (536ms)
```

Green, so we are done ? Let's launch it a second time, exactly the same:

```shell
npx playwright test
```

```txt
Running 1 test using 1 worker

  ✘  1 tests/api.spec.js:6:1 › register, login, create, read back and delete a task (20ms)


  1) tests/api.spec.js:6:1 › register, login, create, read back and delete a task ──────────────────

    Error: expect(received).toBe(expected) // Object.is equality

    Expected: 201
    Received: 409

       8 |
       9 |     const register = await request.post('/register', { data: user })
    > 10 |     expect(register.status()).toBe(201)
         |                               ^
      11 |
...
  1 failed
    tests/api.spec.js:6:1 › register, login, create, read back and delete a task ───────────────────
```

Same code, same test, and it's red. The data of the previous run is still into
PostgreSQL: the `UNIQUE` of our `users` table is refusing the second `alice`,
so the API answers `409`.

Unit tests are isolated by nature, an E2E test is not: the database is shared
state, so each run has to start from a known state.

#### Clean database

Playwright has what we need, a `globalSetup`: a file that runs once, before all
the tests. Let's create `global-setup.js`, it empties our tables:

```js
// global-setup.js
import { pool } from './db.js'

// Playwright runs it once, before all the tests: empties the tables
export default async () => {
    await pool.query('TRUNCATE users, tasks RESTART IDENTITY')
    await pool.end()
}
```

`TRUNCATE` empties the tables (both in the same query, because `tasks` points
to `users`) and `RESTART IDENTITY` puts the `id` counters back to 1. Then tell
Playwright about it in the `playwright.config.js`:

```js
// playwright.config.js
import { defineConfig } from '@playwright/test'

export default defineConfig({
    testDir: './tests',
    globalSetup: './global-setup.js',
    workers: 1,
    reporter: [['list'], ['html', { open: 'never' }]],
    use: {
        baseURL: process.env.BASE_URL || 'http://localhost:8080',
    },
})
```

Launch it twice, like before, the second run now starts from empty tables:

```shell
npx playwright test
npx playwright test
```

```txt
Running 1 test using 1 worker

  ✓  1 tests/api.spec.js:6:1 › register, login, create, read back and delete a task (57ms)

  1 passed (508ms)
```

Green every time (the output of the second run is the one above, the first
one is the same). A clean database is the first rule of an E2E test, now we
can trust a red.

>[!NOTE]
>We reset the data from the test side because we own the database here. Another
>way is a `POST /reset` route into the API, tho you have to be sure it never
>reaches production.

#### Test the front

The API alone is not the whole chain of a real project, there is a page on top
of it. Let's create a tiny one, `public/index.html`: a login form, then a form
to add a task and the list of tasks.

```html
<!-- public/index.html -->
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Tasks</title>
</head>
<body>
    <form id="login">
        <input name="username" placeholder="username">
        <input name="password" type="password" placeholder="password">
        <button>Login</button>
    </form>
    <p id="error"></p>

    <form id="add" hidden>
        <input name="title" placeholder="new task">
        <button>Add</button>
    </form>
    <ul id="tasks"></ul>

    <script type="module">
        let token

        const call = (path, options = {}) => fetch(path, {
            ...options,
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        })

        const refresh = async () => {
            const tasks = await (await call('/tasks')).json()

            document.getElementById('tasks').innerHTML = ''
            for (const task of tasks) {
                const li = document.createElement('li')
                li.textContent = task.title
                document.getElementById('tasks').append(li)
            }
        }

        document.getElementById('login').onsubmit = async (event) => {
            event.preventDefault()
            const body = JSON.stringify(Object.fromEntries(new FormData(event.target)))
            const response = await call('/login', { method: 'POST', body })

            if (!response.ok)
                return document.getElementById('error').textContent = 'Wrong username or password'

            token = (await response.json()).token
            document.getElementById('login').hidden = true
            document.getElementById('add').hidden = false
            await refresh()
        }

        document.getElementById('add').onsubmit = async (event) => {
            event.preventDefault()
            const body = JSON.stringify(Object.fromEntries(new FormData(event.target)))
            await call('/tasks', { method: 'POST', body })
            event.target.reset()
            await refresh()
        }
    </script>
</body>
</html>
```

The API serves it itself, so there is no CORS and no second server to start. In
the `server.js`, add this line under `app.use(express.json())`:

```js
app.use(express.static('public'))
```

And in the `Dockerfile` the folder must be copied, add this line under the
`COPY db.js server.js ./` one:

```dockerfile
COPY public ./public
```

```shell
docker compose up -d --build api
```

Now the test, `tests/ui.spec.js`. We create the user through the API (it's
faster and it's not what we test here), then everything else is done like a
user, with a real browser:

```js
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
```

`getByPlaceholder` and `getByRole` find the elements the way a user sees them,
not with a CSS selector that breaks at the first redesign. And `expect(...)` on
a locator (how we find an element into the page) waits (5 seconds by default)
until it is true, so we never write a `sleep`.

Now the browsers, it's the `projects` that we removed earlier. Let's put them
back in the `playwright.config.js`, with `devices` that gives the settings of
a real Chrome and a real Firefox, and one `api` project without browser for
the first file:

```js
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
```

We've defined here three projects: the API file runs once, and the same UI
test runs into both browsers. The `trace` line comes from the generated
config, we will use it in a moment.

```shell
npx playwright test
```

```txt
Running 3 tests using 1 worker

  ✓  1 [api] › tests/api.spec.js:6:1 › register, login, create, read back and delete a task (63ms)
  ✓  2 [chromium] › tests/ui.spec.js:4:1 › login on the page and add a task (233ms)
  ✓  3 [firefox] › tests/ui.spec.js:4:1 › login on the page and add a task (756ms)

  3 passed (2.7s)
```

The browser, the API and PostgreSQL did the whole job together.

#### Investigate a broken test

A test that is red is only useful if you find why quickly. Let's break
something on purpose, in the `public/index.html` rename the field of the new
task, as if someone had changed the front without telling the API:

```html
        <input name="name" placeholder="new task">
```

```shell
docker compose up -d --build api
npx playwright test --project=chromium --trace on
```

```txt
Running 1 test using 1 worker

  ✘  1 [chromium] › tests/ui.spec.js:4:1 › login on the page and add a task (5.3s)


  1) [chromium] › tests/ui.spec.js:4:1 › login on the page and add a task ──────────────────────────

    Error: expect(locator).toHaveText(expected) failed

    Locator: getByRole('listitem')
    Expected: "write the workshop"
    Timeout: 5000ms
    Error: element(s) not found

    Call log:
      - Expect "toHaveText" getByRole('listitem') with timeout 5000ms
      - waiting for getByRole('listitem')

...
    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    test-results/ui-login-on-the-page-and-add-a-task-chromium/trace.zip
    Usage:

        npx playwright show-trace test-results/ui-login-on-the-page-and-add-a-task-chromium/trace.zip

  1 failed
```

The test says what is missing (no list item), not why. The `--trace on`
records everything the test did (our config only does it on a retry, and we
have no retries). Open the report:

```shell
npx playwright show-report
```

Open the failed test in the report, then its trace: it's the trace viewer, a
movie of the test where you can look at the page at each action. Look at the
network calls, they list what the page sent to the API:

```txt
register   POST  201
localhost  GET   200
login      POST  200
tasks      GET   200
tasks      POST  400
tasks      GET   200
```

There it is, the `POST /tasks` from the page got a `400`, so the API refused
the body that the front sent, and the list stayed empty. The test was right to
be red, and we found the link of the chain that is guilty in one minute. This
is the benefit of an E2E test: the page alone was fine, the API alone was fine,
only the chain between them was broken, and no unit test of one side could
have seen it.

You can stop the report with `CTRL+C`, then let's put the field back to
`name="title"` and rebuild:

```shell
docker compose up -d --build api
```

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
