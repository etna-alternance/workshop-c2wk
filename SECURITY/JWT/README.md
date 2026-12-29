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

Why not just a cookie with the name of the user ? Because the client stores
it and the client can write whatever it wants into it, we will see it. The
other classic answer is a session: the server keeps a list of the logged users
and the client only has an id, but then every request asks this list, and with
several servers they all have to share it. With a JWT everything is into the
token, and any server that has the secret can check it alone. The price: a
token can't be taken back before its expiration, and everybody can read it.

In this workshop we will create an API with `Node.JS` with 3 routes
(`/register`, `/login` and `/getrole`), see why a simple cookie is not enough,
and then use the `jsonwebtoken` package to sign and check our own tokens.

### Workshop

Let's start the whole project in one go, with the `package.json`, and the
packages that our first routes need:

```shell
npm init -y
npm pkg set type=module
npm i express sqlite3 cookie-parser
```

- `npm init -y` creates the `package.json`.
- `npm pkg set type=module` lets us use `import` into our files.
- [Express](https://expressjs.com/) is for the API,
  [sqlite3](https://github.com/TryGhost/node-sqlite3) for the database and
  `cookie-parser` reads the cookies of the requests.

>[!NOTE]
>`npm` will tell you about a vulnerability and a deprecated package, they come
>from the installation of `sqlite3`, you can ignore it for this workshop.

#### Define the database

At the top of the project let's create a `db.js` file:

```js
// db.js
import sqlite3 from 'sqlite3'

export const db = new sqlite3.Database(':memory:')

db.serialize(() => {
    db.run("CREATE TABLE IF NOT EXISTS users (name VARCHAR(255), role VARCHAR(255))")
    db.run("INSERT INTO users (name, role) VALUES ('marc', 'admin'), ('jean', 'user')")
})
```

We've defined here a SQLite database with a `users` table, each user has a
`name` and a `role`. The `:memory:` means that the database lives into the
memory: nothing to install, and everything is erased when the server stops,
perfect for a workshop. That's why we insert our 2 users right here, `marc` as
an admin and `jean` as a simple user: they are back at each launch.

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

- `register`, inserts another user with its `name` and its `role`.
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

From another terminal let's log in as `jean`. `curl` doesn't keep the cookies
like a browser, so we ask it to save them into a file with the `-c` option:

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

So, who wrote this cookie ? The server sent it, but it's stored on the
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

#### Use the jsonwebtoken package

Let's look into the [introduction of JWT](https://www.jwt.io/introduction), a
token is made of 3 parts separated by dots:

```txt
xxxxx.yyyyy.zzzzz
```

- the header, which says how the token is signed,
- the payload, the data that we want to transport (our `name` and `role`),
- the signature, a hash of the two first parts computed with a secret that
  only the server knows.

We will not write it ourselves, there is a package for it. Let's look into the
[jsonwebtoken repository](https://github.com/auth0/node-jsonwebtoken), into the
README you can find the 2 functions that we need:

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
token that is valid forever is a token that can be stolen forever. And
`jwt.verify` checks it. Let's install it, with
[dotenv](https://github.com/motdotla/dotenv) to load our secret from a file
into `process.env`:

```shell
npm install jsonwebtoken dotenv
```

#### Define the secret

The secret is what signs the tokens, so anyone who reads it can sign a token
for any user. Let's generate a real one and put it into a `.env` file:

```shell
echo "JWT_SECRET=$(node -e "console.log(crypto.randomBytes(32).toString('hex'))")" > .env
```

>[!WARNING]
>The `.env` file is **NEVER** committed. Put it into a `.gitignore` right now:
>
>```shell
>echo ".env" >> .gitignore
>echo "node_modules" >> .gitignore
>```

#### Replace the cookie by a token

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

- `jwt.sign` makes the token from the `name` and the `role`, with the secret
  of the `.env` and a lifetime of `1h`.
- `jwt.verify` checks it. It doesn't return `null`, it throws an error if the
  signature is wrong or if the token is expired, that's why it's into a `try`.
- `httpOnly: true` on the cookie: the JavaScript of a web page can't read it
  anymore, only the browser sends it. If someone injects a script into your
  website, this script can't steal the token.

Look at the `getRole`, it doesn't ask the database anymore: everything that we
need is into the token, and we can trust it because we checked its signature.

Then the `server.js` has to load the `.env`, add the `dotenv` lines:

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

Then log in as `jean` again:

```shell
curl -i -c cookies.txt -X POST http://localhost:8080/login -H "Content-Type: application/json" -d '{"name": "jean"}'
```

```txt
HTTP/1.1 200 OK
Set-Cookie: token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJuYW1lIjoiamVhbiIsInJvbGUiOiJ1c2VyIiwiaWF0IjoxNzk2OTg0OTg1LCJleHAiOjE3OTY5ODg1ODV9.uIa4vGO6PNdV_G_pUdx9H0kwi2-TWl9z-EvThAq0pfM; Path=/; HttpOnly

{"name":"jean","role":"user"}
```

Here is our token, with its 3 parts, and the `HttpOnly` at the end of the
cookie. Let's take it from the `cookies.txt` file (it's the last field) and ask
the package to decode it:

```shell
TOKEN=$(grep token cookies.txt | awk '{print $7}')
node -e "const jwt = require('jsonwebtoken'); console.log(JSON.stringify(jwt.decode(process.argv[1], { complete: true }), null, 2))" $TOKEN
```

```json
{
  "header": {
    "alg": "HS256",
    "typ": "JWT"
  },
  "payload": {
    "name": "jean",
    "role": "user",
    "iat": 1796984985,
    "exp": 1796988585
  },
  "signature": "uIa4vGO6PNdV_G_pUdx9H0kwi2-TWl9z-EvThAq0pfM"
}
```

The header says how it is signed, the payload is what we put (`name` and
`role`) plus two fields added by `expiresIn`: `iat` (issued at) is the date of
creation of the token and `exp` its date of expiration, in seconds since 1970,
one hour later. The signature is the hash of the two others with our secret.

>[!WARNING]
>Everybody can read a JWT, it's signed, not encrypted: `jwt.decode` didn't
>even need the secret. You can put a name or a role into it, **NEVER** a
>password or any sensitive data.

#### Try to hack it again

The old trick doesn't work anymore, `getRole` only reads the `token` cookie:

```shell
curl -w "%{http_code}\n" -b "name=marc" -X POST http://localhost:8080/getrole
```

```txt
Unauthorized401
```

So let's be smarter: we can read the payload, so we can write our own one,
with the role `admin`, and put it in place of the payload of our real token,
keeping its header and its signature:

```shell
FAKE=$(node -e "console.log(Buffer.from(JSON.stringify({ name: 'jean', role: 'admin' })).toString('base64url'))")
HEADER=$(echo $TOKEN | cut -d. -f1)
SIGNATURE=$(echo $TOKEN | cut -d. -f3)
curl -w "%{http_code}\n" -b "token=$HEADER.$FAKE.$SIGNATURE" -X POST http://localhost:8080/getrole
```

```txt
Unauthorized401
```

Refused, and the terminal of the API tells why:

```txt
JsonWebTokenError invalid signature
```

The signature was computed for `"role":"user"`, and to compute the right one
for `"role":"admin"` you need the secret, that never leaves the server. The
real token still works:

```shell
curl -w "%{http_code}\n" -b cookies.txt -X POST http://localhost:8080/getrole
```

```txt
{"name":"jean","role":"user"}200
```

#### Expire the token

Let's check that the expiration really works, put `expiresIn: '10s'` in place
of `'1h'` into the `index.js`, relaunch the API and log in again. Ask your role
right now, and then after 10 seconds:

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

Put back `'1h'`. You can check that everything is in place, the API must
refuse a request without a token:

```shell
curl -w "%{http_code}\n" -X POST http://localhost:8080/getrole
```

And if it answers `401`, log in as `jean` and just ask your role !
