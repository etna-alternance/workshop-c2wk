# Cheat sheet for OpenID Connect & Google

## OpenID Connect

### Preamble

OAuth 2.0 is an authorization framework: it lets an application act on behalf
of a user on another service, without ever knowing the password of this user.
The user logs in on the service, and the application receives an
`access_token`, a key to call the API of the service in the name of the user.
It says what the application is allowed to do, not who the user is.

OpenID Connect is an identity layer on top of OAuth 2.0. Same flow, but when
the application asks the `openid` scope it also receives an `id_token`, a JWT
signed by the provider that says who logged in. It also defines a `userinfo`
endpoint to ask more about the user, and a discovery document where the
provider lists all its endpoints.

The `id_token` is a JWT, if you don't remember how it's built and why we check
its signature, the [JWT workshop](../JWT/README.md) is all about it.

In this workshop we will launch [Keycloak](https://www.keycloak.org/) with
Docker as our own OpenID provider, with a realm `etna` and a user `jean`, write
a `Node.JS` login page that goes through the whole flow by hand, replace our
code by the `openid-client` library, and then log in with Google changing only
the `.env` file.

>[!NOTE]
>The OpenID Foundation certifies the providers and the libraries that follow
>the standard: Google says its endpoint is OpenID Certified, Keycloak lists its
>certified profiles into its [documentation](https://www.keycloak.org/securing-apps/specifications),
>and `openid-client` is certified too.
>
> See more here: https://openid.net/certification/

### Workshop

Let's look into the [Keycloak getting started for Docker](https://www.keycloak.org/getting-started/getting-started-docker),
the "Start Keycloak" part gives:

>From a terminal, enter the following command to start Keycloak:
>```shell
>docker run -p 127.0.0.1:8080:8080 -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin quay.io/keycloak/keycloak:26.8.2 start-dev
>```
>
>https://www.keycloak.org/getting-started/getting-started-docker#_start_keycloak

- `-p 127.0.0.1:8080:8080`, Keycloak listens on the port `8080` into the
  container, we will put it on the `8180` of our machine.
- `KC_BOOTSTRAP_ADMIN_USERNAME` and `KC_BOOTSTRAP_ADMIN_PASSWORD`, the admin
  of Keycloak, created at the first launch.
- `start-dev`, the development mode: plain `http`, a database into the
  container, nothing to configure. Keycloak even tells it when it starts:
  `Running the server in development mode. DO NOT use this configuration in production.`

Then the doc goes on with a lot of clicks into the admin console to create a
realm, a user and a client. You would have to do it again each time the
container is recreated, so let's scrap the [import doc](https://www.keycloak.org/server/importExport)
instead:

>You are also able to import realms when the server is starting by using the
>`--import-realm` option.
>
>When you set the `--import-realm` option, the server is going to try to import
>any realm configuration file from the `data/import` directory.
>
>For the Keycloak containers, the import directory is `/opt/keycloak/data/import`
>
>https://www.keycloak.org/server/importExport#_importing_a_realm_during_startup

So we only have to write a JSON file and put it into this folder.

#### Define the realm

So, which fields go into this file ? The [Admin REST API documentation](https://www.keycloak.org/docs-api/latest/rest-api/index.html#RealmRepresentation)
describes a realm with the `RealmRepresentation`, and it's a really long long
long list: more than 150 fields for the realm, 44 for a client, 29 for a user. Don't
panic, almost everything has a default value, we only need a few of them.

At the top of the project let's create a `realm.json` file:

```json
{
    "realm": "etna",
    "enabled": true,
    "clients": [
        {
            "clientId": "etna-app",
            "secret": "etna-client-secret",
            "redirectUris": ["http://localhost:8120/callback"]
        }
    ],
    "users": [
        {
            "username": "jean",
            "email": "jean@etna.local",
            "firstName": "Jean",
            "lastName": "Dupont",
            "enabled": true,
            "credentials": [{ "type": "password", "value": "password" }]
        }
    ]
}
```

- `realm`, a realm is a space with its own users and applications, here
  `etna`, `enabled` to use it. Keycloak already has one, `master`, only for
  its admin.
- `clients`, the applications that can ask Keycloak to log someone in, here
  our future app `etna-app`. It has a `secret`, so it's a "confidential"
  client: our server proves who it is with this secret, the browser never sees
  it.
- `redirectUris`, the only addresses where Keycloak accepts to send the user
  back after the login, here our app on the port `8120`. Keep in mind this
  field, we will try to cheat with it.
- `users`, `jean` with the password `password`. The `firstName`, `lastName`
  and `email` are there because otherwise Keycloak asks them at the first
  login, with an "Update Account Information" page.

>[!WARNING]
>A password and a secret written in clear into a file, **ONLY IN LOCAL STATE**.

#### Launch Keycloak

Now let's write the `docker run` of the doc into a `compose.yml` file, with
our port, our admin, and our realm:

```yaml
services:
  keycloak:
    image: quay.io/keycloak/keycloak:26.8.2
    command: start-dev --import-realm
    environment:
      KC_BOOTSTRAP_ADMIN_USERNAME: etna-admin
      KC_BOOTSTRAP_ADMIN_PASSWORD: etna-password
    ports:
      - "8180:8080"
    volumes:
      - ./realm.json:/opt/keycloak/data/import/realm.json
```

We've defined here a `keycloak` service, using the version `26.8.2` of the
image, launched with `start-dev --import-realm`, and our `realm.json` is put
into the import directory.

There is no volume for the data on purpose, the doc says:

>If a realm already exists in the server, the import operation is skipped.
>
>https://www.keycloak.org/server/importExport#_importing_a_realm_during_startup

So with a fresh container each time (`docker compose down` then `up`), every
change into the `realm.json` is taken. Now you can launch your Keycloak !

```shell
docker compose up -d
```

And let's ask it right away the configuration of our realm:

```shell
curl http://localhost:8180/realms/etna/.well-known/openid-configuration
```

```txt
curl: (56) Recv failure: Connection reset by peer
```

Keep your calm, Keycloak is a big Java server, it needs around `30` seconds
before answering. You can follow it into its logs:

```shell
docker compose logs -f keycloak
```

```txt
keycloak-1  | 2026-12-01 13:04:47,743 INFO  [org.keycloak.exportimport.util.ImportUtils] (main) Realm 'etna' imported
keycloak-1  | 2026-12-01 13:04:47,835 INFO  [org.keycloak.services] (main) KC-SERVICES0077: Created temporary admin user with username etna-admin
keycloak-1  | 2026-12-01 13:04:48,099 INFO  [io.quarkus] (main) Keycloak 26.8.2 on JVM (powered by Quarkus 3.40.1.1) started in 14.961s. Listening on: http://0.0.0.0:8080
```

When you see `started`, our realm is imported and Keycloak is ready
(`CTRL+C` to leave the logs).

>[!NOTE]
>You can see everything into the admin console, http://localhost:8180/admin
>with `etna-admin` / `etna-password`: `Manage realms` > `etna` > `Clients` >
>`etna-app`, our `redirectUris` is the `Valid redirect URIs` field. The
>yellow banner about a "temporary admin user" is fine for a workshop.

#### Discovery

The interesting part of OpenID Connect is that every provider gives its
configuration at the same address, `/.well-known/openid-configuration`. Let's
ask it again:

```shell
curl http://localhost:8180/realms/etna/.well-known/openid-configuration
```

```txt
{"issuer":"http://localhost:8180/realms/etna","authorization_endpoint":"http://localhost:8180/realms/etna/protocol/openid-connect/auth","token_endpoint":"http://localhost:8180/realms/etna/protocol/openid-connect/token","introspection_endpoint":"http://localhost:8180/realms/etna/protocol/openid-connect/token/introspect","userinfo_endpoint":"http://localhost:8180/realms/etna/protocol/openid-connect/userinfo","end_session_endpoint":"http://localhost:8180/realms/etna/protocol/openid-connect/logout","frontchannel_logout_session_supported":true,"frontchannel_logout_supported":true,"jwks_uri":"http://localhost:8180/realms/etna/protocol/openid-connect/certs","check_session_iframe":"http://localhost:8180/realms/etna/protocol/openid-connect/login-status-iframe.html","grant_types_supported":["authorization_code","client_credentials","implicit","password","refresh_token", ...
```

You will have a pretty JSON with a lot of text (56 fields on one line), we
only need 5 of them, so let's cut it with [jq](https://jqlang.org/):

```shell
curl -s http://localhost:8180/realms/etna/.well-known/openid-configuration | jq '{issuer, authorization_endpoint, token_endpoint, userinfo_endpoint, jwks_uri}'
```

```json
{
  "issuer": "http://localhost:8180/realms/etna",
  "authorization_endpoint": "http://localhost:8180/realms/etna/protocol/openid-connect/auth",
  "token_endpoint": "http://localhost:8180/realms/etna/protocol/openid-connect/token",
  "userinfo_endpoint": "http://localhost:8180/realms/etna/protocol/openid-connect/userinfo",
  "jwks_uri": "http://localhost:8180/realms/etna/protocol/openid-connect/certs"
}
```

Much more simple to read, so here the fields:

- `issuer`, the name of the provider, it will be written into every token it
  signs (the `iss` field). It's the only value that our app has to know, the
  rest is found from it.
- `authorization_endpoint`, where we send the user to log in, into the
  browser.
- `token_endpoint`, where our server exchanges the code that comes back
  against the tokens, from server to server.
- `userinfo_endpoint`, where we can ask who is the user with an
  `access_token`.
- `jwks_uri`, the public keys of the provider, to check the signature of the
  tokens.

>[!TIP]
>If you don't have `jq`, open the URL into Firefox, it shows the JSON with a
>filter.

#### Define the app

Initialize the Node.JS project creating the `package.json`:

```shell
npm init -y
npm pkg set type=module
```

Then install [Express](https://expressjs.com/), `express-session` to remember
the user between two requests, and `dotenv` to read our configuration:

```shell
npm i express express-session dotenv
```

Our app needs the `issuer`, the `clientId` and the `secret` of our
`realm.json`, plus a secret to sign the session cookie, let's put them into a
`.env` file:

```shell
cat > .env <<'EOF'
PROVIDER=Keycloak
ISSUER=http://localhost:8180/realms/etna
CLIENT_ID=etna-app
CLIENT_SECRET=etna-client-secret
EOF
echo "SESSION_SECRET=$(node -e "console.log(crypto.randomBytes(32).toString('hex'))")" >> .env
```

>[!WARNING]
>The `.env` file is **NEVER** committed, the one who has the client secret can
>talk to the provider as your app. Put it into a `.gitignore` right now:
>
>```shell
>echo ".env" >> .gitignore
>echo "node_modules" >> .gitignore
>```

Now at the top of the project let's create a `server.js` file, with the login
page and the redirection to Keycloak:

```js
// server.js
import crypto from 'crypto'
import express from 'express'
import session from 'express-session'
import dotenv from 'dotenv'

dotenv.config()

const app = express()
const port = process.env.PORT || 8120
const redirectUri = `http://localhost:${port}/callback`

app.use(session({ secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false }))

const response = await fetch(`${process.env.ISSUER}/.well-known/openid-configuration`)
const metadata = await response.json()

const random = () => crypto.randomBytes(32).toString('base64url')

app.get('/', (req, res) => {
    const user = req.session.user

    if (!user) {
        return res.send(`<a href="/login"><button>Login with ${process.env.PROVIDER}</button></a>`)
    }

    return res.send(`<p>hello ${user.name} (${user.email})</p>`)
})

app.get('/login', (req, res) => {
    req.session.state = random()
    req.session.nonce = random()
    req.session.verifier = random()

    const params = new URLSearchParams({
        response_type: 'code',
        client_id: process.env.CLIENT_ID,
        redirect_uri: redirectUri,
        scope: 'openid profile email',
        state: req.session.state,
        nonce: req.session.nonce,
        code_challenge: crypto.createHash('sha256').update(req.session.verifier).digest('base64url'),
        code_challenge_method: 'S256',
    })

    return res.redirect(`${metadata.authorization_endpoint}?${params}`)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Let's decrypt it:

- `session(...)`, gives to each browser a cookie with an id, and
  `req.session` is an object kept into the memory of the server for this id.
  We will not overexplain it, it's the simplest session that works.
- the `fetch` at the top is the discovery, by hand: we read the
  `authorization_endpoint` from the `ISSUER`, like we did with `curl`.
- `GET /`, our login page: a button if nobody is logged, a hello otherwise.
- `GET /login`, sends the browser to the `authorization_endpoint` of
  Keycloak with all the parameters of the request.

This part is super important, here the parameters:

- `response_type: 'code'`, we ask the "authorization code" flow: Keycloak
  will give back a code, not the tokens directly.
- `client_id` and `redirect_uri`, who we are and where to send the user back,
  it must be one of the `redirectUris` of our realm.
- `scope: 'openid profile email'`, `openid` is what turns OAuth 2.0 into
  OpenID Connect (we want an `id_token`), `profile` and `email` ask the name
  and the email of the user.
- `state`, a random value that we keep into the session, Keycloak gives it
  back with the code: the callback must come from a login that we started.
- `nonce`, another random value, Keycloak writes it into the `id_token`: the
  token belongs to this login and can't be replayed.
- `code_challenge` and `code_challenge_method: 'S256'`, this is PKCE: we keep
  a random `verifier` and send only its `SHA256` hash. When we exchange the
  code we will send the `verifier` itself, so someone who steals the code
  can't use it without it.

Now you can launch your app !

```shell
node server.js
```

```txt
◇ injected env (5) from .env
server started on port 8120
```

#### Login by hand

Open http://localhost:8120 into your browser and click on
`Login with Keycloak`. You are now on Keycloak, with a "Sign in to your
account" form, and the address bar has all our parameters:

```txt
http://localhost:8180/realms/etna/protocol/openid-connect/auth?response_type=code&client_id=etna-app&redirect_uri=http%3A%2F%2Flocalhost%3A8120%2Fcallback&scope=openid+profile+email&state=UitJd0TKO88YwzOuDM599QcZ1wCIYCTDYcEsusJl_7k&nonce=YrOMWuNQ5GGMnnpI5NcWLk43JFJTqftQrW2lEx4pFMI&code_challenge=mT33je5fKfsKbxsZwQVNFPhxi1ykOEbqIEDD-iU_4y8&code_challenge_method=S256
```

Before typing anything, let's try to cheat: anybody can change this URL, so
what if someone sends the code to its own server ? Into the address bar,
replace `localhost%3A8120` by `localhost%3A8121` and press `Enter`:

```txt
We are sorry...

Invalid parameter: redirect_uri
```

Refused, and Keycloak says why into its logs (`docker compose logs keycloak`):

```txt
keycloak-1  | 2026-12-01 13:05:16,362 WARN  [org.keycloak.events] (executor-thread-3) type="LOGIN_ERROR", realmId="ff45b7e2-bd80-4a92-9bc8-af8737e80fb1", realmName="etna", clientId="etna-app", userId="null", ipAddress="172.25.0.1", error="invalid_redirect_uri", redirect_uri="http://localhost:8121/callback"
```

Keycloak only sends the code to the `redirectUris` written into our realm,
that's why this field must be exact.

Go back to http://localhost:8120, click again on the button, and this time
log in with `jean` / `password` and `Sign In`. Keycloak sends you back to our
app:

```txt
Cannot GET /callback
```

Don't panic, we didn't write this route yet, look at the address bar:

```txt
http://localhost:8120/callback?state=2ly6VFlJGboQwADruDeyu-Y28wcAvCCUqwTRGTo3UzQ&session_state=pTvX44hdvNdn023FLWTqLWI8&iss=http%3A%2F%2Flocalhost%3A8180%2Frealms%2Fetna&code=6bb7c3b8-aee2-0e2f-51ae-daba5d0a9a89.pTvX44hdvNdn023FLWTqLWI8.73759023-4154-4015-b9d3-228017419f7f
```

Here is the answer of Keycloak: our `state`, the `iss` of the provider, and
the `code`. This code is not a token, it's a ticket that our server will
exchange, once, against the tokens.

#### The callback

Let's add the `/callback` route, here is the whole `server.js`:

```js
// server.js
import crypto from 'crypto'
import express from 'express'
import session from 'express-session'
import dotenv from 'dotenv'

dotenv.config()

const app = express()
const port = process.env.PORT || 8120
const redirectUri = `http://localhost:${port}/callback`

app.use(session({ secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false }))

const response = await fetch(`${process.env.ISSUER}/.well-known/openid-configuration`)
const metadata = await response.json()

const random = () => crypto.randomBytes(32).toString('base64url')

app.get('/', (req, res) => {
    const user = req.session.user

    if (!user) {
        return res.send(`<a href="/login"><button>Login with ${process.env.PROVIDER}</button></a>`)
    }

    return res.send(`<p>hello ${user.name} (${user.email})</p>`)
})

app.get('/login', (req, res) => {
    req.session.state = random()
    req.session.nonce = random()
    req.session.verifier = random()

    const params = new URLSearchParams({
        response_type: 'code',
        client_id: process.env.CLIENT_ID,
        redirect_uri: redirectUri,
        scope: 'openid profile email',
        state: req.session.state,
        nonce: req.session.nonce,
        code_challenge: crypto.createHash('sha256').update(req.session.verifier).digest('base64url'),
        code_challenge_method: 'S256',
    })

    return res.redirect(`${metadata.authorization_endpoint}?${params}`)
})

app.get('/callback', async (req, res) => {
    if (!req.session.state || req.query.state !== req.session.state) {
        return res.sendStatus(403)
    }

    const response = await fetch(metadata.token_endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'authorization_code',
            code: req.query.code,
            redirect_uri: redirectUri,
            client_id: process.env.CLIENT_ID,
            client_secret: process.env.CLIENT_SECRET,
            code_verifier: req.session.verifier,
        }),
    })
    const tokens = await response.json()

    console.log(tokens)

    const payload = tokens.id_token.split('.')[1]
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString())

    if (claims.nonce !== req.session.nonce) {
        return res.sendStatus(403)
    }

    req.session.user = { name: claims.name, email: claims.email }

    return res.redirect('/')
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

The new route does 4 things:

- it checks that the `state` that comes back is the one of our session,
  `403` otherwise.
- it sends the `code` to the `token_endpoint`, from our server, with our
  `client_secret` and the PKCE `code_verifier`. The `redirect_uri` must be
  the same as the one of the login.
- it decodes the payload of the `id_token`, the second part of the JWT, like
  we did by hand into the JWT workshop, and checks the `nonce`.
- it puts the name and the email into the session, and goes back to `/`.

Relaunch the app (`CTRL+C` then `node server.js`), go to
http://localhost:8120 and click on the button. Keycloak doesn't even ask the
password this time, it remembers that `jean` is logged in on its side, and
you're back on our page:

```txt
hello Jean Dupont (jean@etna.local)
```

The terminal of the app shows what the `token_endpoint` answered (the tokens
are cut here):

```txt
{
  access_token: 'eyJhbGciOiJSUzI1NiIsInR5cCIgOiAiSldUIiwia2lkIiA6ICI5dHJfTzhwSHdRblJXODBmX1JCX3pYN3E0QWpNbDZnY3VrSWFJT3pTWlFVIn0.eyJleHAiOjE3OTYxMzA2MjQsImlh...',
  expires_in: 300,
  refresh_expires_in: 1800,
  refresh_token: 'eyJhbGciOiJIUzUxMiIsInR5cCIgOiAiSldUIiwia2lkIiA6ICIxZWU5YTk0OC00ZjNmLTQ1ZjktYjc1NC03NzhjMGU0OWEzZWMifQ.eyJleHAiOjE3OTYxMzIxMjQsImlh...',
  token_type: 'Bearer',
  id_token: 'eyJhbGciOiJSUzI1NiIsInR5cCIgOiAiSldUIiwia2lkIiA6ICI5dHJfTzhwSHdRblJXODBmX1JCX3pYN3E0QWpNbDZnY3VrSWFJT3pTWlFVIn0.eyJleHAiOjE3OTYxMzA2MjQsImlh...',
  'not-before-policy': 0,
  session_state: 'pTvX44hdvNdn023FLWTqLWI8',
  scope: 'openid email profile'
}
```

The `access_token` is the OAuth 2.0 part, the `id_token` is the OpenID Connect
part. Let's decrypt the `id_token`, copy yours (the whole token, the 3 parts)
at the end of this command:

```shell
node -e "console.log(Buffer.from(process.argv[1].split('.')[1], 'base64url').toString())" <your id_token>
```

```json
{"exp":1796130624,"iat":1796130324,"auth_time":1796130317,"jti":"ac380e8f-2afc-0663-8fbe-0ea1b1836201","iss":"http://localhost:8180/realms/etna","aud":"etna-app","sub":"e3b69919-e1cc-4dbe-a6aa-83527da9bca4","typ":"ID","azp":"etna-app","nonce":"krFuGCwGF729KmecVSU-dk3RTjtXQibStSUS9-LbWQc","sid":"pTvX44hdvNdn023FLWTqLWI8","at_hash":"ZvW5x-5Yx42U9Ao6RgDe9w","acr":"0","email_verified":false,"name":"Jean Dupont","preferred_username":"jean","given_name":"Jean","family_name":"Dupont","email":"jean@etna.local"}
```

- `iss`, who signed it, our `issuer`.
- `aud`, for who it is, our `client_id`: a token made for another app must be
  refused.
- `sub`, the id of `jean` into Keycloak, it never changes, it's what you store
  into your database to recognize him.
- `iat` and `exp`, its creation and its expiration, 5 minutes later.
- `nonce`, the one of our session.
- `name`, `email`..., the user, thanks to the `profile` and `email` scopes.

#### Use the access token

The `access_token` is a key to call an API in the name of `jean`, and Keycloak
has one: the `userinfo_endpoint`. Copy your `access_token` and send it into
the `Authorization` header:

```shell
curl http://localhost:8180/realms/etna/protocol/openid-connect/userinfo -H "Authorization: Bearer <your access_token>"
```

```json
{"sub":"e3b69919-e1cc-4dbe-a6aa-83527da9bca4","email_verified":false,"name":"Jean Dupont","preferred_username":"jean","given_name":"Jean","family_name":"Dupont","email":"jean@etna.local"}
```

Without the header, Keycloak answers `401 Unauthorized` with a
`WWW-Authenticate: Bearer realm="etna"` header. The token lives `300`
seconds (`expires_in`), if it's expired open http://localhost:8120/login to
get new ones.

That's delegated authorization: our app calls an API as `jean`, and never saw
his password.

#### Get hacked

So, what is our `state` check for ? Let's call our callback ourselves, with a
code and a state that don't come from our login:

```shell
curl -w "%{http_code}\n" "http://localhost:8120/callback?code=stolen&state=whatever"
```

```txt
Forbidden403
```

Refused. Without this check, an attacker could send you a link to our
callback with its own code, and you would be logged in our app as him without
noticing it.

Tho, look at what we do with the `id_token`: we read it, and we believe it.
We never checked its signature with the keys of the `jwks_uri`, nor that the
`iss`, the `aud` and the `exp` are right. It's exactly the cookie of the JWT
workshop: whoever can change it between Keycloak and us decides who is
logged, and our Keycloak is in plain `http`.

We could write all those checks by hand, but this is the part you don't want
to get wrong, so let's use a library that does it.

#### Use openid-client

Let's look into the [openid-client repository](https://github.com/panva/openid-client),
the "Certification" part says:

>Filip Skokan has certified that this software conforms to the Basic, FAPI 1.0,
>and FAPI 2.0 Relying Party Conformance Profiles of the OpenID Connect™
>protocol.
>
>https://github.com/panva/openid-client#certification

And a bit lower the "Quick start" gives the 3 functions that we need:

>```ts
>let config: client.Configuration = await client.discovery(
>  server,
>  clientId,
>  clientSecret,
>)
>```
>
>```ts
>let redirectTo: URL = client.buildAuthorizationUrl(config, parameters)
>```
>
>```ts
>let tokens: client.TokenEndpointResponse = await client.authorizationCodeGrant(
>  config,
>  getCurrentUrl(),
>  {
>    pkceCodeVerifier: code_verifier,
>    expectedState: state,
>  },
>)
>```
>
>https://github.com/panva/openid-client#quick-start

So `discovery` replaces our `fetch` of the configuration,
`buildAuthorizationUrl` our `URLSearchParams`, and `authorizationCodeGrant`
our whole callback. Let's install it:

```shell
npm i openid-client@6
```

>[!WARNING]
>The version `6` changed everything, that's why we ask the `@6`. If you find a
>tutorial with `Issuer.discover(...)` and `new issuer.Client(...)`, it's the
>old version `5`, it doesn't work anymore with the `6`.

Here is the whole `server.js` with `openid-client`:

```js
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
```

Same as the previous, but this time:

- `client.randomState()`, `randomNonce()` and `randomPKCECodeVerifier()`
  replace our `random`, and `calculatePKCECodeChallenge` our hash.
- `buildAuthorizationUrl` adds the `client_id` and the `response_type` by
  itself.
- `authorizationCodeGrant` takes the URL of the callback, checks the answer
  of Keycloak, exchanges the code, and validates the `id_token`: the `iss`,
  the `aud`, the `exp`, the `nonce`... (`idTokenExpected: true`, no
  `id_token` is an error too). It throws an error if anything is wrong,
  that's why it's into a `try`, and the reason is into `err.cause`.
- `tokens.claims()` gives the payload of the `id_token`, once validated.

We don't need the `crypto` import anymore. The interesting part is the end of
`discovery`: `undefined` keeps the default way to send our secret (into the
body, like we did), and `execute` is a list of functions applied to the
configuration:

- `allowInsecureRequests`, accepts `http`, only for our local Keycloak (the
  doc even marks it as deprecated, to make it stand out).
- `enableNonRepudiationChecks`, the interesting part: the library checks the
  signature of the `id_token` with the keys of the `jwks_uri`. Its doc says
  why it's not on by default:

>Validating signatures of JWTs received via direct communication between the
>client and a TLS-secured endpoint (which it is here) is not mandatory since
>the TLS server validation is used to validate the issuer instead of checking
>the token signature.
>
>https://github.com/panva/openid-client/blob/main/docs/functions/enableNonRepudiationChecks.md

So with `https` the TLS proves that the token comes from the provider, but our
Keycloak is in `http`, nothing proves it, so we ask the library to check the
signature.
Keep in mind that the validation of the `id_token` is the step you must
**NEVER** skip: the signature (or `https` to the provider), the `iss`, the
`aud`, the `exp` and the `nonce`, otherwise anybody can be anybody.

>[!WARNING]
>Without `allowInsecureRequests` the app stops with
>`ClientError: only requests to HTTPS are allowed`, the library refuses to talk
>to a provider in plain `http`, and it's right, our Keycloak is in `start-dev`.

Relaunch the app, go to http://localhost:8120 and click on the button:

```shell
node server.js
```

```txt
hello Jean Dupont (jean@etna.local)
```

Then let's call our callback ourselves again, this time with the `iss` that
Keycloak adds into its answers, the library wants it too:

```shell
curl -w "%{http_code}\n" "http://localhost:8120/callback?code=stolen&state=whatever&iss=http://localhost:8180/realms/etna"
```

```txt
Forbidden403
```

Refused too, and the terminal of the app tells that it's the `state` again, tho
now it's the library that checks it:

```txt
OAUTH_INVALID_RESPONSE unexpected "state" response parameter encountered
```

---
## Google

### Preamble

Google is an OpenID provider too, its [OpenID Connect documentation](https://developers.google.com/identity/openid-connect/openid-connect)
starts with:

>Google's OAuth 2.0 APIs can be used for both authentication and authorization.
>This document describes our OAuth 2.0 implementation for authentication, which
>conforms to the OpenID Connect specification, and is OpenID Certified.
>
>https://developers.google.com/identity/openid-connect/openid-connect

I'm using the previous part of this workshop. In this part we will create an
OAuth client into the Google Cloud console, and log in with a Google account
into the same app, changing only the `.env`.

### Workshop

Same standard, same address for the configuration, the doc gives it:

>The Discovery document for Google's OpenID Connect service may be retrieved
>from:
>```
>https://accounts.google.com/.well-known/openid-configuration
>```
>
>https://developers.google.com/identity/openid-connect/openid-connect#discovery

Let's ask it with our `jq` cut:

```shell
curl -s https://accounts.google.com/.well-known/openid-configuration | jq '{issuer, authorization_endpoint, token_endpoint, userinfo_endpoint, jwks_uri}'
```

```json
{
  "issuer": "https://accounts.google.com",
  "authorization_endpoint": "https://accounts.google.com/o/oauth2/v2/auth",
  "token_endpoint": "https://oauth2.googleapis.com/token",
  "userinfo_endpoint": "https://openidconnect.googleapis.com/v1/userinfo",
  "jwks_uri": "https://www.googleapis.com/oauth2/v3/certs"
}
```

We can easily see that it's the same 5 fields, with other URLs. Our app only
reads them from the `issuer`, so the `issuer` of Google,
`https://accounts.google.com`, is the only URL that we need.

#### Configure the consent screen

Before creating a client, Google wants to know who is asking, it's the
screen your users see when they log in. Let's look into the
[Google doc to configure it](https://developers.google.com/workspace/guides/configure-oauth-consent):

>1. In the Google API Console, go to Menu > **Google Auth platform** > **Branding**.
>2. If you see a message that says **Google Auth platform not configured yet**, click **Get Started**:
>   1. Under **App Information**, in **App name**, enter an **App name**.
>   2. In **User support email**, choose a support email address where users can contact you if they have questions about their consent.
>   3. Click **Next**.
>   4. Under **Audience**, select the user type for your app.
>   5. Click **Next**.
>   6. Under **Contact Information**, enter an **Email address** where you can be notified about any changes to your project.
>   7. Click **Next**.
>   8. Under **Finish**, review the Google API Services User Data Policy and if you agree, select **I agree to the Google API Services: User Data Policy**.
>   9. Click **Continue**.
>   10. Click **Create**.
>   11. If you selected **External** for user type, add test users:
>       1. Click **Audience**.
>       2. Under **Test users**, click **Add users**.
>       3. Enter your email address and any other authorized test users, then click **Save**.
>
>https://developers.google.com/workspace/guides/configure-oauth-consent#configure_oauth_consent

You will be asked to create a project first if you don't have one, you can
choose whatever name you want. For the `App name` let's put `etna-app`, and
for the `Audience` choose `External`, then add your own Google address as a
test user: while the app is in "Testing", only the test users can log in.

#### Create the client

Now the client itself, it's our `etna-app` of the `realm.json`, but on the
Google side. The [Google doc for web servers](https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred)
gives:

>1. Go to the Clients page.
>2. Click **Create Client**.
>3. Select the **Web application** application type.
>4. Fill in the form and click **Create**. Applications that use languages and
>   frameworks like PHP, Java, Python, Ruby, and .NET must specify authorized
>   **redirect URIs**.
>
>   For testing, you can specify URIs that refer to the local machine, such as
>   `http://localhost:8080`.
>
>https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred

The [Clients page](https://console.developers.google.com/auth/clients) is
into the same `Google Auth platform` menu. Into the form, under
`Authorized redirect URIs`, add our callback, exactly the same as into the
`realm.json`:

```txt
http://localhost:8120/callback
```

Google refuses the `http` URLs, tho its doc says that `localhost` is exempt:

>Redirect URIs must use the HTTPS scheme, not plain HTTP. Localhost URIs
>(including localhost IP address URIs) are exempt from this rule.
>
>https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation

Click `Create`, and Google gives you the client ID and the client secret. You
can find them again later, the doc says:

>Click the name of your client or the edit () icon. Your client ID and secret
>are at the top of the page.
>
>https://developers.google.com/identity/openid-connect/openid-connect#getcredentials

#### Switch the app

Now let's put the Google values into the `.env`, in place of the Keycloak
ones, keep your `SESSION_SECRET` line as it is:

```txt
PROVIDER=Google
ISSUER=https://accounts.google.com
CLIENT_ID=<your client ID>
CLIENT_SECRET=<your client secret>
```

The client ID ends with `.apps.googleusercontent.com`, like the
`424911365001.apps.googleusercontent.com` of the examples of the doc.

>[!WARNING]
>This time the secret is a real one, linked to your Google account, the
>`.env` is **NEVER** committed. Check that `.env` is into your `.gitignore`.

Nothing to change into the `server.js`, our scope `openid profile email` is
what the doc asks:

>The scope parameter must begin with the `openid` value and then include the
>`profile` value, the `email` value, or both.
>
>https://developers.google.com/identity/openid-connect/openid-connect#scope-param

All the URLs of Google are in `https`, so `allowInsecureRequests` is useless
here, you can remove it from the `execute` list. Leave
`enableNonRepudiationChecks`, checking the signature costs nothing.

You can check that the configuration of Google answers:

```shell
curl -s https://accounts.google.com/.well-known/openid-configuration | jq .issuer
```

And if it answers `"https://accounts.google.com"`, just launch it, and click on
`Login with Google` into http://localhost:8120 !

```shell
node server.js
```
