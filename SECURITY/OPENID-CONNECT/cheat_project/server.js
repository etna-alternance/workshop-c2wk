// server.js
import express from 'express'
import session from 'express-session'
import dotenv from 'dotenv'
import * as client from 'openid-client'

dotenv.config()

const app = express()
const port = process.env.PORT || 8120
const redirectUri = `http://localhost:${port}/callback`

app.use(session({ secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false }))

const config = await client.discovery(
    new URL(process.env.ISSUER),
    process.env.CLIENT_ID,
    process.env.CLIENT_SECRET,
    undefined,
    { execute: [client.allowInsecureRequests, client.enableNonRepudiationChecks] },
)

app.get('/', (req, res) => {
    const user = req.session.user

    if (!user) {
        return res.send(`<a href="/login"><button>Login with ${process.env.PROVIDER}</button></a>`)
    }

    return res.send(`<p>hello ${user.name} (${user.email})</p>`)
})

app.get('/login', async (req, res) => {
    req.session.state = client.randomState()
    req.session.nonce = client.randomNonce()
    req.session.verifier = client.randomPKCECodeVerifier()

    const url = client.buildAuthorizationUrl(config, {
        redirect_uri: redirectUri,
        scope: 'openid profile email',
        state: req.session.state,
        nonce: req.session.nonce,
        code_challenge: await client.calculatePKCECodeChallenge(req.session.verifier),
        code_challenge_method: 'S256',
    })

    return res.redirect(url.href)
})

app.get('/callback', async (req, res) => {
    try {
        const tokens = await client.authorizationCodeGrant(config, new URL(req.url, redirectUri), {
            pkceCodeVerifier: req.session.verifier,
            expectedState: req.session.state,
            expectedNonce: req.session.nonce,
            idTokenExpected: true,
        })
        const claims = tokens.claims()

        console.log(claims)
        console.log('access_token', tokens.access_token)

        req.session.user = { name: claims.name, email: claims.email }

        return res.redirect('/')
    } catch (err) {
        console.log(err.code, err.cause?.message ?? err.cause)

        return res.sendStatus(403)
    }
})

app.listen(port, () => {
    console.log('server started on port', port)
})
