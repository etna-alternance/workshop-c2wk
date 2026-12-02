# Cheat sheet for Security

## Web security

### Preamble

Web application security is the part of information security that deals with
the security of websites, web applications and web services, and with the
attacks that target them.

Said more simply: everything that the client sends to your server can be
written by someone who wants to break it. The [OWASP](https://owasp.org/) (an
open community about application security) keeps a list of the most common
mistakes, the [OWASP Top 10](https://owasp.org/www-project-top-ten/), and
almost every one of them is a server that trusted the client too much.

In this workshop we will create a small login API with `Node.JS` and `SQLite`,
then hack it 3 times, with a SQL injection, by stealing the passwords and by
trying every password, and fix it after each attack.

### Workshop

Initialize the Node.JS project creating the `package.json` and install
[Express](https://expressjs.com/) and [sqlite3](https://www.npmjs.com/package/sqlite3):

```shell
npm init -y
npm pkg set type=module
npm i express sqlite3
```

#### Define the API

Let's create a `db.js` file with a database into the memory and a table for
our users:

```js
// db.js
import sqlite3 from 'sqlite3'

export const db = new sqlite3.Database(':memory:')

db.serialize(() => {
    db.run("CREATE TABLE IF NOT EXISTS users (name VARCHAR(255), password VARCHAR(255))")
})
```

Then a `server.js` file with two routes, one to create an account and one to
log in, written as a lot of people write them the first time:

```js
// server.js
import express from 'express'

import { db } from './db.js'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

app.post('/register', (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    const query = `INSERT INTO users (name, password) VALUES ('${name}', '${password}')`

    db.run(query, (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        return res.sendStatus(201)
    })
})

app.post('/login', (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    const query = `SELECT * FROM users WHERE name = '${name}' AND password = '${password}'`

    console.log(query)

    db.get(query, (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user) {
            return res.sendStatus(401)
        }

        return res.status(200).json(user)
    })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

We build the SQL query with the values of the body, and if the database finds
a user with this name and this password, we are logged in. The
`console.log(query)` prints each query that we send to the database, we will
need it soon.

```shell
node server.js
```

Into another terminal, let's create two accounts with the same password:

```shell
curl -X POST http://localhost:8080/register -H 'Content-Type: application/json' -d '{"name": "marc", "password": "etna-password"}'
curl -X POST http://localhost:8080/register -H 'Content-Type: application/json' -d '{"name": "jean", "password": "etna-password"}'
```

And log in, once with the good password:

```shell
curl -X POST http://localhost:8080/login -H 'Content-Type: application/json' -d '{"name": "marc", "password": "etna-password"}'
```

```txt
{"name":"marc","password":"etna-password"}
```

And once with a wrong one:

```shell
curl -X POST http://localhost:8080/login -H 'Content-Type: application/json' -d '{"name": "marc", "password": "no idea"}'
```

```txt
Unauthorized
```

It works, `marc` is logged in with the good password and not without it.

>[!NOTE]
>The database is into the memory, so each time you restart the server the
>users are gone, create the accounts again after each restart.

#### Inject SQL

Now we are the attacker, we know that `marc` exists but not the password. Let's
send a name with a `'` into it, we put the body into a `hack.json` file to
avoid fighting with the quotes of the shell:

```shell
cat > hack.json <<'EOF'
{ "name": "marc' --", "password": "no idea" }
EOF
```

```shell
curl -X POST http://localhost:8080/login -H 'Content-Type: application/json' -d @hack.json
```

```txt
{"name":"marc","password":"etna-password"}
```

We are logged in as `marc` with a wrong password, and we even received the
real one. Look at what the server printed:

```txt
SELECT * FROM users WHERE name = 'marc' --' AND password = 'no idea'
```

Let's decrypt it: our `'` closed the text of the name, so for the database the
name is only `marc`. Then `--` starts a comment in SQL, so all the rest of the
line, the check of the password, is not executed anymore. We did not send a
name, we sent a piece of SQL, and the server put it into its query without
asking anything.

This is the SQL injection, and the `/register` route has the same problem.

#### Use placeholders

Let's scrap the doc of the OWASP:
- https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html

>**Resolution:** define the SQL structure separately from its data values,
>then bind those values through the database API:
>
>- use parameterized queries for dynamic data values;
>
>https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html#introduction

So we never put the values into the query ourselves, we put a `?` where each
value goes and we give the values next to the query, into an array. `sqlite3`
then sends them to the database as values, whatever they contain. Here is the
whole `server.js`:

```js
// server.js
import express from 'express'

import { db } from './db.js'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

app.post('/register', (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    db.run(`INSERT INTO users (name, password) VALUES (?, ?)`, [name, password], (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        return res.sendStatus(201)
    })
})

app.post('/login', (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    db.get(`SELECT * FROM users WHERE name = ? AND password = ?`, [name, password], (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user) {
            return res.sendStatus(401)
        }

        return res.status(200).json(user)
    })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Restart the server, create the 2 accounts again, and launch the same attack:

```shell
curl -X POST http://localhost:8080/login -H 'Content-Type: application/json' -d @hack.json
```

```txt
Unauthorized
```

This time the database looked for a user whose name is exactly `marc' --`,
quote and dashes included, and there is none.

>[!WARNING]
>**NEVER** build a query with the values of the client, with `+` or with
>`${}`. It's the same for every database and every language, they all have
>placeholders.

#### Steal the passwords

Log in as `marc` with the real password, and look at the answer again:

```txt
{"name":"marc","password":"etna-password"}
```

The password is stored as it is into the database, and our API even sends it
back. If one day someone gets a copy of the database (an injection that we
missed, a backup that leaks...), the password of everyone is into it, and as
people use the same password everywhere, their mails are open too.

Let's scrap the doc of the OWASP again:
- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html

>Passwords should never be stored in plain text. Instead, they must be
>protected using strong, slow hashing algorithms such as Argon2id, bcrypt, or
>PBKDF2.
>
>https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#introduction

A hash is a function that turns a text into another text, and that can't be
reversed: from the hash you can't find the password. To check a password, we
hash what the user sends and we compare the two hashes.

Let's do it by hand first with the `sha256` of Node.JS, we add a `hash`
function at the top of the `server.js` and we use it into both queries:

```js
// server.js
import crypto from 'crypto'
import express from 'express'

import { db } from './db.js'

const hash = (password) => {
    return crypto.createHash('sha256').update(password).digest('hex')
}

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

app.post('/register', (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    db.run(`INSERT INTO users (name, password) VALUES (?, ?)`, [name, hash(password)], (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        return res.sendStatus(201)
    })
})

app.post('/login', (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    db.get(`SELECT * FROM users WHERE name = ? AND password = ?`, [name, hash(password)], (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user) {
            return res.sendStatus(401)
        }

        return res.status(200).json(user)
    })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Restart the server, create the 2 accounts again, and log in with `marc`:

```shell
curl -X POST http://localhost:8080/login -H 'Content-Type: application/json' -d '{"name": "marc", "password": "etna-password"}'
```

```txt
{"name":"marc","password":"63d83c9b9225606a62be08df973a6da78d0d19516ac4e767630726a570d14d70"}
```

Then with `jean`:

```shell
curl -X POST http://localhost:8080/login -H 'Content-Type: application/json' -d '{"name": "jean", "password": "etna-password"}'
```

```txt
{"name":"jean","password":"63d83c9b9225606a62be08df973a6da78d0d19516ac4e767630726a570d14d70"}
```

The password is not readable anymore, tho the OWASP said "slow", and here are
the two problems of our hash:

- `marc` and `jean` have exactly the same hash, so we know that they have the
  same password. Find one and you have both.
- `sha256` is made to be fast, a graphic card computes billions of them each
  second. An attacker takes a list of common passwords, hashes them all, and
  looks for the same hashes into our database.

You can check it yourself, everyone gets the same hash for the same text:

```shell
echo -n etna-password | sha256sum
```

```txt
63d83c9b9225606a62be08df973a6da78d0d19516ac4e767630726a570d14d70  -
```

#### Use bcrypt

This is exactly what [bcrypt](https://www.npmjs.com/package/bcrypt) fixes:
it adds a random value to each password before hashing it (the "salt"), so two
identical passwords never give the same hash, and it's slow on purpose. Let's
install it:

```shell
npm i bcrypt
```

Into its page you can find the two functions that we need, with promises:

>```javascript
>bcrypt.hash(myPlaintextPassword, saltRounds).then(function(hash) {
>    // Store hash in your password DB.
>});
>```
>```javascript
>// Load hash from your password DB.
>bcrypt.compare(myPlaintextPassword, hash).then(function(result) {
>    // result == true
>});
>```
>
>https://www.npmjs.com/package/bcrypt#with-promises

As the salt is random, we can't hash the password again and look for the same
hash into the database. So now we look for the user by its name only, and we
give the password and the stored hash to `bcrypt.compare`. Here is the whole
`server.js`:

```js
// server.js
import express from 'express'
import bcrypt from 'bcrypt'

import { db } from './db.js'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

app.post('/register', async (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    const hash = await bcrypt.hash(password, 10)

    db.run(`INSERT INTO users (name, password) VALUES (?, ?)`, [name, hash], (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        return res.sendStatus(201)
    })
})

app.post('/login', (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    db.get(`SELECT * FROM users WHERE name = ?`, [name], async (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user) {
            return res.sendStatus(401)
        }

        const valid = await bcrypt.compare(password, user.password)

        if (!valid) {
            return res.sendStatus(401)
        }

        return res.status(200).json(user)
    })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Restart the server, create the 2 accounts again, and log in with both, same
commands as before, here is what `marc` and then `jean` receive:

```txt
{"name":"marc","password":"$2b$10$ZNCvBqhLGePMriP8O0x7f.XxHd2nzup/PPQm9ynRBZ/ybmaf9ELu6"}
```

```txt
{"name":"jean","password":"$2b$10$/ouTZba4GZ1H6b85KbC93.UL5qbyShvM0A0OnJpwqAwBrRMWD108u"}
```

Same password, two different hashes, and yours will be different from mine.
The hash contains everything that `bcrypt.compare` needs, `$2b` is the
algorithm, `$10` the cost that we gave to `bcrypt.hash` (2^10 rounds, the more
you put the slower it is) and then the salt and the hash glued together.

Now, the API has no reason to send a hash to the client, so let's send back
only the name, replace the last `return` of the `/login` route:

```js
        return res.status(200).json({ name: user.name })
```

```txt
{"name":"marc"}
```

#### Try every password

Our passwords are safe into the database, tho nothing stops someone from
trying them one by one on our `/login` route. Restart the server, create the
account of `marc` again, and let's be the attacker with a small list of
common passwords:

```shell
for password in 123456 password azerty etna etna-admin etna-password; do
    curl -s -o /dev/null -w "$password %{http_code}\n" -X POST http://localhost:8080/login -H 'Content-Type: application/json' -d "{\"name\": \"marc\", \"password\": \"$password\"}"
done
```

```txt
123456 401
password 401
azerty 401
etna 401
etna-admin 401
etna-password 200
```

The `-w` of `curl` prints only the status code of each answer: 5 refused, and
the 6th is the good one. Here we tried 6 passwords, a real attacker tries
millions of them, and our API answers to all of them. This is the brute force.

#### Limit the tries

A human never needs 100 tries to type a password, so we will refuse the
requests after a few tries. Let's look into the page of
[express-rate-limit](https://www.npmjs.com/package/express-rate-limit), at the
top you can see:

>```ts
>import { rateLimit } from 'express-rate-limit'
>
>const limiter = rateLimit({
>	windowMs: 15 * 60 * 1000, // 15 minutes
>	limit: 100, // Limit each IP to 100 requests per `window` (here, per 15 minutes).
>	standardHeaders: 'draft-8', // draft-6: `RateLimit-*` headers; draft-7 & draft-8: combined `RateLimit` header
>	legacyHeaders: false, // Disable the `X-RateLimit-*` headers.
>	ipv6Subnet: 56, // Set to 60 or 64 to be less aggressive, or 52 or 48 to be more aggressive
>	// store: ... , // Redis, Memcached, etc. See below.
>})
>
>// Apply the rate limiting middleware to all requests.
>app.use(limiter)
>```
>
>https://www.npmjs.com/package/express-rate-limit

Way too much options, we only need the first two: `windowMs`, how long the
server remembers the requests, and `limit`, how many requests are allowed in
this time for one IP. Let's install it:

```shell
npm i express-rate-limit
```

And put 5 tries every 15 minutes, only on the `/login` route and not on the
whole API, here is the whole `server.js`:

```js
// server.js
import express from 'express'
import bcrypt from 'bcrypt'
import { rateLimit } from 'express-rate-limit'

import { db } from './db.js'

const app = express()
const port = process.env.PORT || 8080

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
})

app.use(express.json())

app.post('/register', async (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    const hash = await bcrypt.hash(password, 10)

    db.run(`INSERT INTO users (name, password) VALUES (?, ?)`, [name, hash], (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        return res.sendStatus(201)
    })
})

app.post('/login', limiter, (req, res) => {
    const name = req.body?.name || ""
    const password = req.body?.password || ""

    db.get(`SELECT * FROM users WHERE name = ?`, [name], async (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user) {
            return res.sendStatus(401)
        }

        const valid = await bcrypt.compare(password, user.password)

        if (!valid) {
            return res.sendStatus(401)
        }

        return res.status(200).json({ name: user.name })
    })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

`limiter` is a middleware, a function that Express runs before our route. It
counts the requests of each IP, and after the 5th it answers itself with
`429 Too Many Requests`, our route is not even called.

>[!NOTE]
>The counters are kept into the memory of the server, like our database. With
>several servers behind a proxy they go into a shared store, a Redis for
>example, the `store` option of the doc.

So now, after 5 wrong passwords, even the good one must be refused for 15
minutes. Restart the server, create the account of `marc` again, and just
launch the attack again !

```shell
for password in 123456 password azerty etna etna-admin etna-password; do
    curl -s -o /dev/null -w "$password %{http_code}\n" -X POST http://localhost:8080/login -H 'Content-Type: application/json' -d "{\"name\": \"marc\", \"password\": \"$password\"}"
done
```
