# Cheat sheet for JWT

## JWT

### Preamble

JSON Web Token (JWT) is a compact, URL-safe means of representing claims to be
transferred between two parties. The claims are encoded as a JSON object that
is digitally signed, so the receiver can check that nobody modified them.

Said more simply: after the login, the server gives to the client a small
piece of text that says "this is jean, he is a user", signed with a secret
that only the server knows. The client sends it back on each request, and the
server only has to check the signature to know who is talking, without asking
the database.

In this workshop we will create an API with `Node.JS` with 3 routes
(`/register`, `/login` and `/getrole`), see why a simple cookie is not enough,
write a JWT by hand to understand how it's made, and then use the
`jsonwebtoken` package.

### Workshop

Initialize the Node.JS project creating the `package.json`:

```shell
npm init -y
npm pkg set type=module
```

Then install [Express](https://expressjs.com/) for the API,
[sqlite3](https://github.com/TryGhost/node-sqlite3) for the database and
`cookie-parser` to read the cookies of the requests:

```shell
npm i express sqlite3 cookie-parser
```

#### Define the database

At the top of the project let's create a `db.js` file:

```js
// db.js
import sqlite3 from 'sqlite3'

export const db = new sqlite3.Database(':memory:')

db.serialize(() => {
    db.run("CREATE TABLE IF NOT EXISTS users (name VARCHAR(255), role VARCHAR(255))")
})
```

We've defined here a SQLite database with a `users` table, each user has a
`name` and a `role`. The `:memory:` means that the database lives into the
memory: nothing to install, and everything is erased when the server stops,
perfect for a workshop.

#### Define the routes

Now let's create an `index.js` file with what our 3 routes do:

```js
// index.js
import { db } from './db.js'

export const register = (req, res) => {
    const name = req.body?.name || "default_name"
    const role = req.body?.role || "default_role"

    db.run(`INSERT INTO users (name, role) VALUES (?, ?)`, [name, role], (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        console.log(`${name} with role ${role} registered`)

        return res.sendStatus(200)
    })
}

export const login = (req, res) => {
    const name = req.body?.name || "default_name"

    db.get(`SELECT * FROM users WHERE name = ?`, [name], (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user) {
            return res.sendStatus(404)
        }

        res.cookie('name', user.name)

        return res.status(200).json(user)
    })
}

export const getRole = (req, res) => {
    const name = req.cookies?.name || ""

    if (name === "") {
        return res.sendStatus(401)
    }

    db.get(`SELECT * FROM users WHERE name = ?`, [name], (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user) {
            return res.sendStatus(404)
        }

        return res.status(200).json({ name: user.name, role: user.role })
    })
}
```

- `register`, inserts a user with its `name` and its `role`.
- `login`, looks for the user, and if it exists it puts its name into a
  cookie. This cookie is how the server will remember us on the next requests.
- `getRole`, reads the name from the cookie and answers with the role of this
  user. No cookie, no role: `401`.

>[!NOTE]
>To stay focused on the token, there is no password here, giving a name that
>exists is enough to log in. A real login checks a hashed password before
>giving anything.

Then a `server.js` file to bind them to the routes:

```js
// server.js
import express from 'express'
import cookieParser from 'cookie-parser'

import { register, login, getRole } from './index.js'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())
app.use(cookieParser())

app.post('/register', (req, res) => {
    return register(req, res)
})

app.post('/login', (req, res) => {
    return login(req, res)
})

app.post('/getrole', (req, res) => {
    return getRole(req, res)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

`express.json()` reads the JSON body of the requests, and `cookieParser()`
fills `req.cookies` with the cookies that the client sent. Now you can launch
your API !

```shell
node server.js
```

#### Log in with a cookie

From another terminal let's register 2 users, `marc` as an admin and `jean`
as a simple user:

```shell
curl -X POST http://localhost:8080/register -H "Content-Type: application/json" -d '{"name": "marc", "role": "admin"}'
curl -X POST http://localhost:8080/register -H "Content-Type: application/json" -d '{"name": "jean", "role": "user"}'
```

Then let's log in as `jean`. `curl` doesn't keep the cookies like a browser,
so we ask it to save them into a file with the `-c` option:

```shell
curl -i -c cookies.txt -X POST http://localhost:8080/login -H "Content-Type: application/json" -d '{"name": "jean"}'
```

```txt
HTTP/1.1 200 OK
Set-Cookie: name=jean; Path=/

{"name":"jean","role":"user"}
```

The `Set-Cookie` header is the server telling to the client "keep this and
send it back to me". Now let's ask our role, sending the saved cookies with
the `-b` option:

```shell
curl -b cookies.txt -X POST http://localhost:8080/getrole
```

```txt
{"name":"jean","role":"user"}
```

It works, the server knows that we are `jean`.

#### Get hacked

Tho, who wrote this cookie ? The server sent it, but it's stored on the
client, and the client can write whatever it wants into it. Let's send our
own cookie by hand:

```shell
curl -b "name=marc" -X POST http://localhost:8080/getrole
```

```txt
{"name":"marc","role":"admin"}
```

We never logged in as `marc`, and we are admin. The server believes the
cookie because it has no way to know if it wrote it itself or not.

So we need a cookie that the client can read but can't modify without the
server noticing it. This is exactly what a JWT is.

#### Write a JWT by hand

Let's look at the [introduction of JWT](https://www.jwt.io/introduction), a
token is made of 3 parts separated by dots:

```txt
xxxxx.yyyyy.zzzzz
```

- the header, which says how the token is signed,
- the payload, the data that we want to transport (our `name` and `role`),
- the signature.

The header and the payload are only JSON written in `base64url` (a base64
that can go into a URL). The signature is a hash of the two first parts,
computed with a secret that only the server knows, here with `HMAC SHA256`.

We have everything for this into Node.JS, so let's write it ourselves into a
`token.js` file:

```js
// token.js
import crypto from 'crypto'

const SECRET = 'etna-secret'

const encode = (object) => {
    return Buffer.from(JSON.stringify(object)).toString('base64url')
}

const sign = (data) => {
    return crypto.createHmac('sha256', SECRET).update(data).digest('base64url')
}

export const createToken = (payload) => {
    const header = encode({ alg: 'HS256', typ: 'JWT' })
    const body = encode(payload)

    return `${header}.${body}.${sign(`${header}.${body}`)}`
}

export const verifyToken = (token) => {
    const [header, body, signature] = token.split('.')

    if (sign(`${header}.${body}`) !== signature) {
        return null
    }

    return JSON.parse(Buffer.from(body, 'base64url').toString())
}
```

- `encode`, transforms an object into JSON and then into `base64url`.
- `sign`, computes the signature of a text with our `SECRET`.
- `createToken`, builds the 3 parts and glues them with dots.
- `verifyToken`, the interesting part: it computes again the signature of the
  header and the payload that it received, and compares it with the one into
  the token. If someone modified a single char, the signatures are different
  and we return `null`.

Now we can use it into the `index.js`, the `login` puts a token into the
cookie instead of the name, and the `getRole` reads the user from the token:

```js
// index.js
import { db } from './db.js'
import { createToken, verifyToken } from './token.js'

export const register = (req, res) => {
    const name = req.body?.name || "default_name"
    const role = req.body?.role || "default_role"

    db.run(`INSERT INTO users (name, role) VALUES (?, ?)`, [name, role], (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        console.log(`${name} with role ${role} registered`)

        return res.sendStatus(200)
    })
}

export const login = (req, res) => {
    const name = req.body?.name || "default_name"

    db.get(`SELECT * FROM users WHERE name = ?`, [name], (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user) {
            return res.sendStatus(404)
        }

        res.cookie('token', createToken({ name: user.name, role: user.role }))

        return res.status(200).json(user)
    })
}

export const getRole = (req, res) => {
    const token = req.cookies?.token || ""

    if (token === "") {
        return res.sendStatus(401)
    }

    const user = verifyToken(token)
    if (!user) {
        return res.sendStatus(401)
    }

    return res.status(200).json({ name: user.name, role: user.role })
}
```

Look at the `getRole`, it doesn't ask the database anymore: everything that
we need is into the token, and we can trust it because we checked its
signature.

Relaunch the API (`CTRL+C` then `node server.js`). The database is in memory,
so register `marc` and `jean` again, then log in as `jean`:

```shell
curl -i -c cookies.txt -X POST http://localhost:8080/login -H "Content-Type: application/json" -d '{"name": "jean"}'
```

```txt
HTTP/1.1 200 OK
Set-Cookie: token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJuYW1lIjoiamVhbiIsInJvbGUiOiJ1c2VyIn0.ZI5v1wPGzBRcH6fBUoKVpoLiSWcTVv2QnerIyofAgOo; Path=/

{"name":"jean","role":"user"}
```

Here is our token, with its 3 parts. Let's decrypt the two first ones with the
`base64` command:

```shell
echo eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9 | base64 -d
echo eyJuYW1lIjoiamVhbiIsInJvbGUiOiJ1c2VyIn0 | base64 -d
```

```txt
{"alg":"HS256","typ":"JWT"}{"name":"jean","role":"user"}
```

>[!WARNING]
>Everybody can read a JWT, it's signed, not encrypted. You can put a name or
>a role into it, **NEVER** a password or any sensitive data.

>[!TIP]
>If `base64` says `invalid input`, it's because `base64url` removes the `=` at
>the end (and uses `-` and `_` where `base64` uses `+` and `/`), the text is
>still readable. You can paste the whole token into https://www.jwt.io to read
>it.

#### Try to hack it again

The old trick doesn't work anymore, `getRole` only reads the `token` cookie:

```shell
curl -w "%{http_code}\n" -b "name=marc" -X POST http://localhost:8080/getrole
```

```txt
Unauthorized401
```

So let's be smarter: we can read the payload, so we can write our own one,
with the role `admin`:

```shell
echo -n '{"name":"jean","role":"admin"}' | base64
```

```txt
eyJuYW1lIjoiamVhbiIsInJvbGUiOiJhZG1pbiJ9
```

And put it in place of the payload of our real token, keeping its header and
its signature:

```shell
curl -w "%{http_code}\n" -b "token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJuYW1lIjoiamVhbiIsInJvbGUiOiJhZG1pbiJ9.ZI5v1wPGzBRcH6fBUoKVpoLiSWcTVv2QnerIyofAgOo" -X POST http://localhost:8080/getrole
```

```txt
Unauthorized401
```

Refused. The signature was computed for `"role":"user"`, and to compute the
right one for `"role":"admin"` you need the secret, that never leaves the
server.

#### Use the jsonwebtoken package

We now know what is behind, so we can stop doing it by hand. Let's look into
the [jsonwebtoken repository](https://github.com/auth0/node-jsonwebtoken), at
the top of the README you can see:

```shell
npm install jsonwebtoken
```

Before replacing anything, let's check that our token made by hand is a real
JWT for this package, with the same secret:

```shell
node -e "import('jsonwebtoken').then(({ default: jwt }) => console.log(jwt.verify(process.argv[1], 'etna-secret')))" eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJuYW1lIjoiamVhbiIsInJvbGUiOiJ1c2VyIn0.ZI5v1wPGzBRcH6fBUoKVpoLiSWcTVv2QnerIyofAgOo
```

```txt
{ name: 'jean', role: 'user' }
```

It accepts it, our 20 lines were doing exactly the same as the package.

Into the README you can also find the 2 functions that we need:

>```js
>var token = jwt.sign({ foo: 'bar' }, 'shhhhh');
>```
>
>```javascript
>jwt.sign({
>  data: 'foobar'
>}, 'secret', { expiresIn: '1h' });
>```
>
>https://github.com/auth0/node-jsonwebtoken#usage

So `jwt.sign` takes the payload, the secret, and options like `expiresIn`: a
token that is valid forever is a token that can be stolen forever.

#### Define the secret

Our secret is written into the code for now, so anyone who reads the code can
sign tokens. Let's generate a real one and put it into a `.env` file:

```shell
echo "JWT_SECRET=$(node -e "console.log(crypto.randomBytes(32).toString('hex'))")" > .env
```

And install [dotenv](https://github.com/motdotla/dotenv) to load it into
`process.env`:

```shell
npm install dotenv
```

>[!WARNING]
>The `.env` file is **NEVER** committed, the one who has the secret can sign
>a token for any user. Put it into a `.gitignore` right now:
>
>```shell
>echo ".env" >> .gitignore
>echo "node_modules" >> .gitignore
>```

#### Replace our code by the package

Here is the whole `index.js` with `jsonwebtoken`:

```js
// index.js
import jwt from 'jsonwebtoken'

import { db } from './db.js'

export const register = (req, res) => {
    const name = req.body?.name || "default_name"
    const role = req.body?.role || "default_role"

    db.run(`INSERT INTO users (name, role) VALUES (?, ?)`, [name, role], (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        console.log(`${name} with role ${role} registered`)

        return res.sendStatus(200)
    })
}

export const login = (req, res) => {
    const name = req.body?.name || "default_name"

    db.get(`SELECT * FROM users WHERE name = ?`, [name], (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user) {
            return res.sendStatus(404)
        }

        const token = jwt.sign({ name: user.name, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' })

        res.cookie('token', token, { httpOnly: true })

        return res.status(200).json(user)
    })
}

export const getRole = (req, res) => {
    const token = req.cookies?.token || ""

    if (token === "") {
        return res.sendStatus(401)
    }

    try {
        const user = jwt.verify(token, process.env.JWT_SECRET)

        return res.status(200).json({ name: user.name, role: user.role })
    } catch (err) {
        console.log(err.name, err.message)

        return res.sendStatus(401)
    }
}
```

Same as the previous, but this time:

- `jwt.sign` replaces our `createToken`, with the secret of the `.env` and a
  lifetime of `1h`.
- `jwt.verify` replaces our `verifyToken`. It doesn't return `null`, it throws
  an error if the signature is wrong or if the token is expired, that's why
  it's into a `try`.
- `httpOnly: true` on the cookie: the JavaScript of a web page can't read it
  anymore, only the browser sends it. If someone injects a script into your
  website, this script can't steal the token.

We don't need our `token.js` anymore, you can remove it.

Then the `server.js` has to load the `.env`, add the `dotenv` lines at the
top:

```js
// server.js
import express from 'express'
import cookieParser from 'cookie-parser'
import dotenv from 'dotenv'

import { register, login, getRole } from './index.js'

dotenv.config()

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())
app.use(cookieParser())

app.post('/register', (req, res) => {
    return register(req, res)
})

app.post('/login', (req, res) => {
    return login(req, res)
})

app.post('/getrole', (req, res) => {
    return getRole(req, res)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Relaunch the API, `dotenv` tells you that it found our secret:

```txt
◇ injected env (1) from .env
server started on port 8080
```

Register `marc` and `jean` again, and log in as `jean`:

```shell
curl -i -c cookies.txt -X POST http://localhost:8080/login -H "Content-Type: application/json" -d '{"name": "jean"}'
```

```txt
HTTP/1.1 200 OK
Set-Cookie: token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJuYW1lIjoiamVhbiIsInJvbGUiOiJ1c2VyIiwiaWF0IjoxNzk0OTA3NjE5LCJleHAiOjE3OTQ5MTEyMTl9.-xTvSzszfh8yfXz1VCN-WBQhIXV2Mxey7nBQF0mjiE8; Path=/; HttpOnly
```

We can see the `HttpOnly` at the end of the cookie, and if you decrypt the
payload you will find two new fields:

```txt
{"name":"jean","role":"user","iat":1794907619,"exp":1794911219}
```

`iat` (issued at) is the date of creation of the token and `exp` its date of
expiration, in seconds since 1970, one hour later.

#### Expire the token

Let's check that the expiration really works, put `expiresIn: '10s'` in place
of `'1h'` into the `index.js`, relaunch the API, register `jean` and log in
again. Ask your role right now, and then after 10 seconds:

```shell
curl -w "%{http_code}\n" -b cookies.txt -X POST http://localhost:8080/getrole
```

```txt
{"name":"jean","role":"user"}200
Unauthorized401
```

And the terminal of the API tells why:

```txt
TokenExpiredError jwt expired
```

Put back `'1h'`, the old tokens made by hand are refused too, they were
signed with another secret:

```txt
JsonWebTokenError invalid signature
```

You can check that everything is in place, the API must refuse a request
without a token:

```shell
curl -w "%{http_code}\n" -X POST http://localhost:8080/getrole
```

And if it answers `401`, log in as `jean` and just ask your role !
