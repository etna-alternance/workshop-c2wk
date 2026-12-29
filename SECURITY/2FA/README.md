# Cheat sheet for 2FA

## 2FA

### Preamble

Two-factor authentication (2FA) is a way to prove who you are with two
different things instead of one: something that you know (your password) and
something that you have (your phone). If someone steals the password, he still
can't log in without the phone.

The most common second factor is the TOTP (Time-based One-Time Password,
[RFC 6238](https://www.rfc-editor.org/rfc/rfc6238)): the server and your
authenticator app (Google Authenticator, Aegis, 1Password...) share a secret
once, and then both of them compute the same 6 digits from this secret and
from the current time, a new code every 30 seconds. Nothing travels between
them when you log in except the code you type.

Why a second factor ? Passwords leak: a database copied, a password too easy to
guess, the same password used on 10 websites. With only a password, whoever has
it is you. With a TOTP code, the password alone is not enough, and a code that
someone saw is useless after a minute. The price: the user needs his phone at
each login (so we need a way out when he loses it) and the server has more to do
and more to store. And it doesn't stop everything: a fake login page can ask you
the code too and use it right away. The passkeys were made against this, they
only work on the real website.

In this workshop we will extend the login of the JWT workshop, with a Node.JS
API that checks a password, then a 6 digits code, and only then gives the real
JWT. We will use the `otplib` package to compute the codes, enroll a user with
a QR code, and give him 8 backup codes for the day he loses his phone.

### Workshop

Let's set up the whole project in one block, the `package.json`, the packages
of the JWT workshop, the secret and the `.gitignore`:

```shell
npm init -y
npm pkg set type=module
npm i express sqlite3 cookie-parser jsonwebtoken dotenv
echo "JWT_SECRET=$(node -e "console.log(crypto.randomBytes(32).toString('hex'))")" > .env
printf ".env\nnode_modules\ncookies.txt\n" > .gitignore
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` lets us
use `import`, `npm i` installs the same packages as the JWT workshop, the
`echo` puts a random `JWT_SECRET` into a `.env` file and the `printf` keeps
this file (and the `node_modules` and our `cookies.txt`) out of git.

>[!WARNING]
>The `.env` file is **NEVER** committed, same as in the JWT workshop.

>[!NOTE]
>`npm` will tell you about a vulnerability and a deprecated package, they come
>from the installation of `sqlite3`, you can ignore it for this workshop.

#### Start from the JWT login

A quick look at what we take from the [JWT workshop](../JWT/README.md): a
`db.js` with a SQLite database in memory, an `index.js` with the routes, a
`server.js` that binds them, the `JWT_SECRET` of the `.env` file and a
`jsonwebtoken` cookie that lasts `1h`.

There is a hole in this login: you only give a name, and no password. A
second factor is useless on top of a login that already accepts anyone, so we
add a password, and the columns that 2FA needs, into the `db.js`:

```js
// db.js
import sqlite3 from 'sqlite3'

import { hashPassword } from './auth.js'

export const db = new sqlite3.Database(':memory:')

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        name VARCHAR(255),
        role VARCHAR(255),
        password VARCHAR(255),
        totp_secret VARCHAR(255),
        totp_enabled INTEGER DEFAULT 0,
        totp_last_step INTEGER DEFAULT 0
    )`)
    db.run("CREATE TABLE IF NOT EXISTS backup_codes (name VARCHAR(255), hash VARCHAR(255), used INTEGER DEFAULT 0)")
    db.run('INSERT INTO users (name, role, password) VALUES (?, ?, ?)', ['jean', 'user', hashPassword('etna-password')])
})
```

The `password` is a hash, never the password itself, and `hashPassword` comes
from the `auth.js` file that we write a bit later. The database is erased when
the server stops, so the last line creates `jean` again at each launch, without
2FA. `totp_secret` is the secret shared with the phone, `totp_enabled` says if
the enrollment is finished, and `totp_last_step` is the last 30 seconds step
that we accepted (we will see why). `backup_codes` has one line per backup code,
with its hash and if it was already `used`.

#### Use the otplib package

A TOTP code is only a hash of a secret and of the current time, cut down to 6
digits (it's an `HMAC-SHA1` of the number of 30 seconds that passed since
1970, see the [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238)). It's easy to
get wrong, and the apps want the secrets in base32, so we will not write it, we
use a package for it. Let's look into the
[otplib page on npm](https://www.npmjs.com/package/otplib), the most known
one. We also install
[qrcode](https://www.npmjs.com/package/qrcode) for the QR code later:

```shell
npm i otplib@13 qrcode
```

>[!NOTE]
>The version 13 of `otplib` is a complete rewrite, a lot of old tutorials use
>`authenticator.generate(...)` and it doesn't exist anymore. Everything is
>`async` now, and the package README is the thing to read.

In the README we find what we need:

>```typescript
>import { generateSecret, generate, verify, generateURI } from "otplib";
>
>// Generate a secret
>const secret = generateSecret();
>
>// Generate a TOTP token
>const token = await generate({ secret });
>
>// Verify a token — returns VerifyResult, not a boolean
>const result = await verify({ secret, token });
>console.log(result.valid); // true or false
>```
>
>https://www.npmjs.com/package/otplib#quick-start

Let's wrap it into a `totp.js` file, one small function for each thing that
our API will do:

```js
// totp.js
import { generateSecret, generateURI, verify } from 'otplib'
import QRCode from 'qrcode'

// we accept the code of the step before and the step after (30 seconds each)
const TOLERANCE = 30

export const newSecret = () => generateSecret()

// the otpauth:// link that the authenticator apps read from the QR code
export const newUri = (name, secret) => generateURI({ issuer: 'ETNA', label: name, secret })

// the same link drawn with blocks that we can print into a terminal
export const qrToTerminal = (uri) => QRCode.toString(uri, { type: 'terminal', small: true })

// the result is { valid: false } or { valid: true, timeStep, ... }
// afterTimeStep refuses the steps that we already used
export const checkCode = async (secret, code, lastStep) => {
    try {
        return await verify({ secret, token: code, epochTolerance: TOLERANCE, afterTimeStep: lastStep })
    } catch (err) {
        // otplib throws when the code is not 6 digits, for us it's only a wrong code
        return { valid: false }
    }
}
```

`newSecret` gives a random secret in base32 (the format of the apps), `newUri`
builds the `otpauth://` link (we will see it just after), `qrToTerminal` draws
this link as a QR code made of blocks, and `checkCode` checks a code (we will
come back to its options).

And a `code.js` file, that will play the role of the phone: it prints the
code of a secret, now or a number of seconds before or after:

```js
// code.js
import { generate } from 'otplib'

// node code.js <secret> [seconds]: the code of the secret, like the phone does
// (with a number of seconds, the code of that many seconds from now)
const [secret, seconds = 0] = process.argv.slice(2)

console.log(await generate({ secret, epoch: Math.floor(Date.now() / 1000) + Number(seconds) }))
```

Let's see what it gives. We take any base32 secret (the one of the RFC test
key, here), ask a code, wait 30 seconds and ask again:

```shell
node code.js GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
sleep 30
node code.js GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
```

```txt
708926
020655
```

Same secret, and a new code every 30 seconds: this is the whole TOTP. The
server and the phone know the secret and the clock, so they both compute the
same code, and nothing else travels. If you type this secret into your
authenticator app (manual entry), it shows the same 6 digits as `code.js`.

#### Backup codes

The phone is lost, the 2FA is lost with it. So when the user enables it we
will give him 8 codes, to write down somewhere safe, each one works once. As
for the passwords the database only keeps their hash. A password needs a slow
hash like `scrypt`, because people choose passwords that are easy to guess. Here
the codes are random and long (32 hex chars, 128 bits), nobody can try them all,
so a simple `sha256` is enough. Let's create a `backup.js` file:

```js
// backup.js
import crypto from 'crypto'

// a backup code is 32 random hex chars, the database only keeps its hash
export const hashCode = (code) => crypto.createHash('sha256').update(code).digest('hex')

export const newBackupCodes = (count = 8) => {
    return Array.from({ length: count }, () => crypto.randomBytes(16).toString('hex'))
}
```

#### Define the routes

Time to bend the JWT login to our need. First a `auth.js` file with what the
routes share:

```js
// auth.js
import crypto from 'crypto'
import jwt from 'jsonwebtoken'

// password: scrypt with a random salt, saved as "salt:hash"
export const hashPassword = (password) => {
    const salt = crypto.randomBytes(16).toString('hex')

    return `${salt}:${crypto.scryptSync(password, salt, 32).toString('hex')}`
}

export const checkPassword = (password, saved) => {
    const [salt, hash] = saved.split(':')
    const expected = Buffer.from(hash, 'hex')

    return crypto.timingSafeEqual(crypto.scryptSync(password, salt, 32), expected)
}

// the real token, 1 hour, into an httpOnly cookie
export const sendToken = (res, user) => {
    const token = jwt.sign({ name: user.name, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' })

    res.cookie('token', token, { httpOnly: true })

    return res.status(200).json({ name: user.name, role: user.role })
}

// who is the real token of the cookie ? null if there is none or if it's the temporary one
export const readToken = (req) => {
    try {
        const user = jwt.verify(req.cookies?.token || "", process.env.JWT_SECRET)

        return user.step ? null : user
    } catch (err) {
        return null
    }
}
```

`hashPassword` and `checkPassword` keep the password with `scrypt` (it's in
`node:crypto` too) and a random salt. `sendToken` is the `jwt.sign` of the JWT
workshop, moved into a function because two routes need it. `readToken` gives
the user of the cookie, or `null`, and a token with a `step` field is refused,
you will see just after what it is.

Then the `index.js`, the `register` and the `getRole` of the JWT workshop, with
a `login` that checks the password and has two ways out:

```js
// index.js
import jwt from 'jsonwebtoken'

import { db } from './db.js'
import { hashPassword, checkPassword, sendToken, readToken } from './auth.js'

export const register = (req, res) => {
    const name = req.body?.name || "default_name"
    const role = req.body?.role || "default_role"
    const password = req.body?.password || "default_password"

    db.run(`INSERT INTO users (name, role, password) VALUES (?, ?, ?)`, [name, role, hashPassword(password)], (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        console.log(`${name} with role ${role} registered`)

        return res.sendStatus(200)
    })
}

// step 1: the password
export const login = (req, res) => {
    const name = req.body?.name || "default_name"
    const password = req.body?.password || "default_password"

    db.get(`SELECT * FROM users WHERE name = ?`, [name], (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user || !checkPassword(password, user.password)) {
            return res.sendStatus(401)
        }
        if (!user.totp_enabled) {
            return sendToken(res, user)
        }

        // 2FA is on: only a temporary token, that is good for the 2FA step and nothing else
        const tempToken = jwt.sign({ name: user.name, step: '2fa' }, process.env.JWT_SECRET, { expiresIn: '5m' })

        return res.status(200).json({ twoFactor: true, tempToken })
    })
}

export const getRole = (req, res) => {
    const user = readToken(req)

    if (!user) {
        return res.sendStatus(401)
    }

    return res.status(200).json({ name: user.name, role: user.role })
}
```

If the user has no 2FA we give him the real token, like before. If he has it,
the password is not enough anymore: we give him a temporary token, that lasts
`5m` and has a `step: '2fa'` field, so `readToken` and `/getrole` refuse it.
It's good for the second step and for nothing else.

#### Define the second factor

Now the 3 routes of the 2FA into a `routes2fa.js` file:

```js
// routes2fa.js
import jwt from 'jsonwebtoken'

import { db } from './db.js'
import { sendToken, readToken } from './auth.js'
import { newSecret, newUri, qrToTerminal, checkCode } from './totp.js'
import { hashCode, newBackupCodes } from './backup.js'

// enrollment, step 1: a secret for the logged user
export const enroll = (req, res) => {
    const user = readToken(req)
    if (!user) {
        return res.sendStatus(401)
    }

    const secret = newSecret()
    const uri = newUri(user.name, secret)

    // not enabled yet, the first code has to prove that the app has the secret
    // if it's already enabled we touch nothing: a stolen cookie must not remove the 2FA
    db.run(`UPDATE users SET totp_secret = ? WHERE name = ? AND totp_enabled = 0`, [secret, user.name], async function (err) {
        if (err) {
            return res.sendStatus(500)
        }
        if (this.changes === 0) {
            return res.sendStatus(409)
        }

        console.log(await qrToTerminal(uri))

        return res.status(200).json({ secret, uri })
    })
}

// enrollment, step 2: the first code, then 2FA is on and we give the backup codes
export const confirm = (req, res) => {
    const user = readToken(req)
    if (!user) {
        return res.sendStatus(401)
    }

    db.get(`SELECT * FROM users WHERE name = ?`, [user.name], async (err, row) => {
        if (err || !row?.totp_secret) {
            return res.sendStatus(400)
        }

        const result = await checkCode(row.totp_secret, req.body?.code || "", 0)
        if (!result.valid) {
            return res.sendStatus(401)
        }

        // the codes are shown once, here, and saved hashed
        const backupCodes = newBackupCodes()

        db.serialize(() => {
            db.run(`UPDATE users SET totp_enabled = 1, totp_last_step = ? WHERE name = ?`, [result.timeStep, user.name])
            db.run(`DELETE FROM backup_codes WHERE name = ?`, [user.name])
            backupCodes.forEach((backupCode) => {
                db.run(`INSERT INTO backup_codes (name, hash) VALUES (?, ?)`, [user.name, hashCode(backupCode)])
            })
        })

        return res.status(200).json({ backupCodes })
    })
}

// step 2: the code (or a backup code) and the temporary token
export const login2fa = (req, res) => {
    const code = req.body?.code || ""
    const backupCode = req.body?.backupCode || ""

    let name
    try {
        const temp = jwt.verify(req.body?.tempToken || "", process.env.JWT_SECRET)
        if (temp.step !== '2fa') {
            return res.sendStatus(401)
        }
        name = temp.name
    } catch (err) {
        return res.sendStatus(401)
    }

    db.get(`SELECT * FROM users WHERE name = ?`, [name], async (err, user) => {
        if (err || !user) {
            return res.sendStatus(500)
        }

        if (backupCode !== "") {
            // the update only touches an unused code, so a code works once
            return db.run(`UPDATE backup_codes SET used = 1 WHERE name = ? AND hash = ? AND used = 0`, [name, hashCode(backupCode)], function (err) {
                if (err || this.changes === 0) {
                    return res.sendStatus(401)
                }

                return sendToken(res, user)
            })
        }

        const result = await checkCode(user.totp_secret, code, user.totp_last_step)
        if (!result.valid) {
            return res.sendStatus(401)
        }

        console.log(`${name} code accepted, step ${result.timeStep}, delta ${result.delta}`)

        db.run(`UPDATE users SET totp_last_step = ? WHERE name = ?`, [result.timeStep, name])

        return sendToken(res, user)
    })
}
```

`enroll` needs a logged user, makes a secret, saves it and answers with it, and
the server also prints the QR code into its terminal. If the 2FA is already on
it answers `409` (Conflict) and changes nothing, otherwise somebody who steals
the cookie could remove the second factor with one request. `confirm` turns the
2FA on only if the user sends a first valid code, the proof that the app really
has the secret, then it gives the backup codes, that are shown this once and
saved hashed. `login2fa` is the second step of the login: the temporary token
must have `step: '2fa'`, then we check a `code` (and we save the `timeStep` of
it), or a `backupCode`. Only then `sendToken` gives the real token.

The `UPDATE ... WHERE used = 0` is the line to look at: it only touches a code
that was not used yet, so `this.changes` is `1` the first time and `0` after,
even if two requests arrive at the same moment.

Then the `server.js`, with the routes:

```js
// server.js
import express from 'express'
import cookieParser from 'cookie-parser'
import dotenv from 'dotenv'

import { register, login, getRole } from './index.js'
import { enroll, confirm, login2fa } from './routes2fa.js'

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

app.post('/2fa/login', (req, res) => {
    return login2fa(req, res)
})

app.post('/2fa/enroll', (req, res) => {
    return enroll(req, res)
})

app.post('/2fa/confirm', (req, res) => {
    return confirm(req, res)
})

app.post('/getrole', (req, res) => {
    return getRole(req, res)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Launch it:

```shell
node server.js
```

#### Enroll a user

From another terminal, let's log in as `jean`. As the 2FA is not enabled yet, we
get the real token directly:

```shell
curl -c cookies.txt -X POST http://localhost:8080/login -H "Content-Type: application/json" -d '{"name": "jean", "password": "etna-password"}'
```

```txt
{"name":"jean","role":"user"}
```

Now we ask for a secret:

```shell
curl -b cookies.txt -X POST http://localhost:8080/2fa/enroll
```

```txt
{"secret":"VIRQKIRHHFUWPQ4GPF2VTRMGR7R43RBS","uri":"otpauth://totp/ETNA:jean?secret=VIRQKIRHHFUWPQ4GPF2VTRMGR7R43RBS&issuer=ETNA"}
```

The `secret` is what the phone has to keep, and the `uri` is what the QR code
contains: a [Key Uri Format](https://github.com/google/google-authenticator/wiki/Key-Uri-Format)
link with the type (`totp`), the account (`ETNA:jean`), the `secret` and the
`issuer`, that's all the app needs. Look at the terminal of the server, the QR
code is there (in colors into your terminal, here the plain text):

```txt
 ▄▄▄▄▄▄▄ ▄▄▄ ▄   ▄  ▄▄▄ ▄▄▄ ▄  ▄▄▄▄▄▄▄ 
 █ ▄▄▄ █  ▄▀▀▀ ▀██ ▄▀ █▀ ▀▀▄ █ █ ▄▄▄ █ 
 █ ███ █ █▄ █▄█▀ ▀█▄▄▄ ▄▄█▄▀▀█ █ ███ █ 
 █▄▄▄▄▄█ █▀▄ █▀▄ ▄▀▄▀▄▀█ █▀▄ █ █▄▄▄▄▄█ 
 ▄   ▄ ▄▄█▄███▄▄▄▄  ▄▄█ ▄█▀▄▄▄▄▄▄▄▄  ▄ 
   ██▄ ▄▀ ▄▄█▄█▀▄ ▄██  ▄▀▀▀▄▄▄ ▄ ▀█▄▀  
 ▄▀▀█ ▀▄  ▄▄▀ ▀█▀▀ █▀██▄ ▄▄    ██▀▄██▄ 
  █ ▄█▀▄▄█ ██ ▀▀ █▄  █▄▄█▄ ▀█▄▄▄▀█▄▄▄  
 ▀▀▀ ▀▀▄ █▄▀▀▀▄▄▄▀▀█ ▀ ▀▀▄▀█▀▀  ▄█ ███ 
  ▄ ▄█▀▄█▀▀▀ ▀▀▀ █▀ ▀█▄ ▀▀▄▄▄▄ █▄██▄▀  
  ▀██▀ ▄▀█ ▀ ▄  ▄ ██▄ █▄▄█▄ ▄█▄█▀ ▀▀▄▀ 
 █▀ ▄▀█▄▀█▀ ▄▀▀█ █▀█ ▀▄▄█▄ ▀██▀ ▀▀ ▄ █ 
  █ ▀█▄▄▀█ █▄▄▄▄▀█  ▄█▀▀▀▀▀█▀▄▀█ ▀▄█▄▀ 
 ▀ ▄█▀▀▄█▀▀█ ▀█▄▄ ▀██  ▄▄█▀ ▄█  ▄ ▀▀   
 ▄▄▀ ▄ ▄▄ ▄▀ ▀▄█▀█▀ ▀▀█▄█▄ █▀██▄▄▄██▀▄ 
 ▄▄▄▄▄▄▄ █  ▄▄▀██▄▄  ▄▀▀█ ▄ ▀█ ▄ █▀▄█▀ 
 █ ▄▄▄ █ ▄█▀ ▀███▀▀█▄▀ █▄ ▀▄ █▄▄▄█▄█▄  
 █ ███ █  █▀▀ █▄ █▀ ▀█ ▄▀▀▄ ▀▀███ █▄▄  
 █▄▄▄▄▄█ ▄▄▄▀█ █▄ █ ▄▄██ ▄   █▀█ ▄▄ █▄ 
```

>[!NOTE]
>If you have an authenticator app on your phone, scan this QR code and it starts
>to show the codes. In the commands of this workshop we use `code.js`, it
>computes the same codes from the secret, exactly what the app does.

Let's keep the secret into a variable (put your own, the one that `enroll` just
gave you), and ask for the code of right now:

```shell
SECRET=<your secret>
CODE=$(node code.js $SECRET)
echo $CODE
```

```txt
072276
```

First a wrong code, and then the good one:

```shell
curl -w "%{http_code}\n" -b cookies.txt -X POST http://localhost:8080/2fa/confirm -H "Content-Type: application/json" -d '{"code": "000000"}'
curl -b cookies.txt -X POST http://localhost:8080/2fa/confirm -H "Content-Type: application/json" -d "{\"code\": \"$CODE\"}"
```

```txt
Unauthorized401
{"backupCodes":["479bf2622264d63c1661fd71427ec29f","7e6734cbe9ce4fef5ceaaa18d30ba498","4577fa24743ca92dd059056532a4b098",...]}
```

The 2FA is on for `jean`, and here are his 8 backup codes, this is the only
time we see them.

#### Log in in two steps

Let's log in again, now we only get the temporary token:

```shell
curl -X POST http://localhost:8080/login -H "Content-Type: application/json" -d '{"name": "jean", "password": "etna-password"}'
```

```txt
{"twoFactor":true,"tempToken":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJuYW1lIjoiamVhbiIsInN0ZXAiOiIyZmEiLCJpYXQiOjE3OTY5ODUxMzQsImV4cCI6MTc5Njk4NTQzNH0.hw8viuDKw18QSJePt50lbVn460oi32TIt4WNTPo0c5Y"}
```

Let's keep it into a variable (here too, put your own) and try to use it as a
real one:

```shell
TEMP=<your tempToken>
curl -w "%{http_code}\n" -X POST -H "Cookie: token=$TEMP" http://localhost:8080/getrole
```

```txt
Unauthorized401
```

Refused. Now the second step, with a wrong code first:

```shell
curl -w "%{http_code}\n" -X POST http://localhost:8080/2fa/login -H "Content-Type: application/json" -d "{\"tempToken\": \"$TEMP\", \"code\": \"123456\"}"
```

```txt
Unauthorized401
```

Refused. What about the code that we used for the `confirm` ? It's still
good for the clock, so let's try it right now (if more than a minute passed
since the `confirm`, it is refused anyway because it is too old, so do it
quickly to see the real reason):

```shell
curl -w "%{http_code}\n" -X POST http://localhost:8080/2fa/login -H "Content-Type: application/json" -d "{\"tempToken\": \"$TEMP\", \"code\": \"$CODE\"}"
```

```txt
Unauthorized401
```

Tho we refuse it: it's the `afterTimeStep: lastStep` option of `checkCode`. We
saved the step of the last code that we accepted and we refuse this step and
the older ones, so a code that somebody saw over your shoulder can't be played
twice. Let's use the code of the next 30 seconds:

```shell
NEXT=$(node code.js $SECRET 30)
curl -i -c cookies.txt -X POST http://localhost:8080/2fa/login -H "Content-Type: application/json" -d "{\"tempToken\": \"$TEMP\", \"code\": \"$NEXT\"}"
```

```txt
HTTP/1.1 200 OK
Set-Cookie: token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJuYW1lIjoiamVhbiIsInJvbGUiOiJ1c2VyIiwiaWF0IjoxNzk2OTg1MTM0LCJleHAiOjE3OTY5ODg3MzR9.qi2kt1wWil20cNP7axcfI5d6iE2CGWam6PGylWF90sA; Path=/; HttpOnly

{"name":"jean","role":"user"}
```

This time we have the real token, and the terminal of the API says:

```txt
jean code accepted, step 59899505, delta 1
```

`delta 1` means that the code is the one of the next step: `checkCode` has
`epochTolerance: 30`, so a code is accepted from 30 seconds before to 30
seconds after, for the clock of a phone that is not exactly the one of the
server (the RFC recommends at most one step: "We RECOMMEND that at most one
time step is allowed as the network delay"). And now:

```shell
curl -b cookies.txt -X POST http://localhost:8080/getrole
```

```txt
{"name":"jean","role":"user"}
```

>[!WARNING]
>Nothing limits the number of tries here, and 6 digits is only 1 million
>possibilities. A real API needs a rate limit on `/2fa/login`, like the
>brute force part of the [Web security workshop](../WEB-SECURITY/README.md).

#### Use a backup code

The phone is lost ! Let's log in again and use the first backup code in place
of the code (put your own, and the new `tempToken`, the old one expires
after 5 minutes):

```shell
curl -X POST http://localhost:8080/login -H "Content-Type: application/json" -d '{"name": "jean", "password": "etna-password"}'
```

```shell
TEMP=<the new tempToken>
BACKUP=<one of your backup codes>
curl -w "%{http_code}\n" -X POST http://localhost:8080/2fa/login -H "Content-Type: application/json" -d "{\"tempToken\": \"$TEMP\", \"backupCode\": \"$BACKUP\"}"
```

```txt
{"name":"jean","role":"user"}200
```

And the same code a second time:

```shell
curl -w "%{http_code}\n" -X POST http://localhost:8080/2fa/login -H "Content-Type: application/json" -d "{\"tempToken\": \"$TEMP\", \"backupCode\": \"$BACKUP\"}"
```

```txt
Unauthorized401
```

Refused, the code is burnt. And the API must still refuse a request without
a token:

```shell
curl -w "%{http_code}\n" -X POST http://localhost:8080/getrole
```
