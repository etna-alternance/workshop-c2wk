# Cheat sheet for OpenID Connect & Google

## OpenID Connect

### Preamble

OAuth 2.0 is an authorization framework: it lets an application act on behalf
of a user on another service. The user logs in on the service, and the
application receives an `access_token`, a key to call the API of the service in
the name of the user. It says what the application is allowed to do, not who
the user is.

OpenID Connect is an identity layer on top of OAuth 2.0. Same flow, but when
the application asks the `openid` scope it also receives an `id_token`, a JWT
signed by the provider that says who logged in. It also defines a `userinfo`
endpoint to ask more about the user, and a discovery document where the
provider lists all its endpoints.

Without them, every application has its own login: its own table of passwords
to protect (and to leak), its own "forgot my password" form, and one more
password to remember for each user. They move the login to one place, the
provider: the user logs in there, and the application never sees his password.
The price is a flow with several redirections and parameters to get right, and
a dependency, if the provider is down nobody can log in.

The `id_token` is a JWT, if you don't remember how it's built and why we check
its signature, the [JWT workshop](../JWT/README.md) is all about it.

In this workshop we will launch [Keycloak](https://www.keycloak.org/) with
Docker as our own OpenID provider, with a realm `etna` and a user `jean`, write
a `Node.JS` login page with the `openid-client` library, look at what the
provider sends back, and then log in with Google changing only the `.env` file.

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
  container, we will put it on the `8180` of our machine. With `127.0.0.1` only
  our machine can open it, not the whole network.
- `KC_BOOTSTRAP_ADMIN_USERNAME` and `KC_BOOTSTRAP_ADMIN_PASSWORD`, the admin
  of Keycloak, created at the first launch.
- `start-dev`, the development mode: plain `http`, a database into the
  container, nothing to configure. Keycloak even tells it when it starts:
  `Running the server in development mode. DO NOT use this configuration
  in production.`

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
long list: more than 150 fields for the realm, 44 for a client, 29 for a
user. Don't panic, almost everything has a default value, we only need a few
of them.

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
      - "127.0.0.1:8180:8080"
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

Keep your calm, Keycloak is a big Java server, it needs about 10 seconds
before answering (`docker compose logs keycloak` shows `Realm 'etna' imported`,
then `started`). Wait a bit and ask again, the same `curl` then answers the
JSON of the next step.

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

Let's initialize the Node.JS project and install what the login page needs, in
one shot:

```shell
npm init -y
npm pkg set type=module
npm i express express-session dotenv
```

- `npm init -y` creates the `package.json`, and `npm pkg set type=module` lets
  us use `import`.
- [Express](https://expressjs.com/) is our web server, `express-session`
  remembers the user between two requests, and `dotenv` reads our
  configuration.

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

Now at the top of the project let's create a `server.js` file. We could write
the whole flow by hand with `fetch` (the redirection, the exchange of the code,
the decoding of the `id_token`...), but it's the part you don't want to get
wrong, so let's look into the [openid-client repository](https://github.com/panva/openid-client),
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

So `discovery` reads the configuration that we saw with `curl`,
`buildAuthorizationUrl` builds the address of the login, and
`authorizationCodeGrant` does everything when the user comes back. Let's
install it:

```shell
npm i openid-client@6
```

>[!WARNING]
>The version `6` changed everything, that's why we ask the `@6`. If you find a
>tutorial with `Issuer.discover(...)` and `new issuer.Client(...)`, it's the
>old version `5`, it doesn't work anymore with the `6`.

Here is the whole `server.js`:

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
```

Let's decrypt it:

- `session(...)`, gives to each browser a cookie with an id, and
  `req.session` is an object kept into the memory of the server for this id.
  We will not overexplain it, it's the simplest session that works.
- `discovery`, asks the configuration of the `ISSUER`, like we did with `curl`.
- `GET /`, our login page: a button if nobody is logged, a hello otherwise.
- `GET /login`, sends the browser to the `authorization_endpoint` of
  Keycloak with all the parameters of the request.
- `GET /callback`, where Keycloak sends the user back, with a `code`.
  `authorizationCodeGrant` exchanges this code against the tokens and
  validates them, and `tokens.claims()` gives the content of the `id_token`.
  It throws an error if anything is wrong, that's why it's into a `try`, and
  the reason is into `err.cause`. We log the `claims` and the `access_token`
  to look at them in a moment.

This part is super important, here the parameters of `/login`:

- `response_type: 'code'` and `client_id`, added by the library: we ask the
  "authorization code" flow, Keycloak will give back a code, not the tokens
  directly.
- `redirect_uri`, where to send the user back, it must be one of the
  `redirectUris` of our realm.
- `scope: 'openid profile email'`, `openid` is what turns OAuth 2.0 into
  OpenID Connect (we want an `id_token`), `profile` and `email` ask the name
  and the email of the user.
- `state`, a random value that we keep into the session, Keycloak gives it
  back with the code: the callback must come from a login that we started.
- `nonce`, another random value, Keycloak writes it into the `id_token`: the
  token belongs to this login and can't be replayed.
- `code_challenge` and `code_challenge_method: 'S256'`, this is PKCE: we keep
  a random `verifier` and send only its `SHA256` hash. When we exchange the
  code the library sends the `verifier` itself, so someone who steals the
  code can't use it without it.

The end of `discovery` is a list of options for the library:

- `allowInsecureRequests`, accepts `http`, only for our local Keycloak.
- `enableNonRepudiationChecks`, the library checks the signature of the
  `id_token` with the keys of the `jwks_uri`. Our Keycloak is in `http`, so
  nothing else proves that the token comes from it.

>[!WARNING]
>Without `allowInsecureRequests` the app stops with
>`ClientError: only requests to HTTPS are allowed`, the library refuses to talk
>to a provider in plain `http`, and it's right, our Keycloak is in `start-dev`.

Now you can launch your app !

```shell
node server.js
```

```txt
◇ injected env (5) from .env
server started on port 8120
```

#### Login

Open http://localhost:8120 into your browser and click on
`Login with Keycloak`. You are now on Keycloak, with a "Sign in to your
account" form, and the address bar has all our parameters:

```txt
http://localhost:8180/realms/etna/protocol/openid-connect/auth?redirect_uri=http%3A%2F%2Flocalhost%3A8120%2Fcallback&scope=openid+profile+email&state=h3Hj1bz98LTZ3Xy9wg7aVfMzCDTe2prFPmIYSCO6bCU&nonce=bGi47EzwF9tt3zjYLY5Yg_knY8GhX9GOx4TqnkasTYk&code_challenge=QPM86E9Pi44Xjc5EQl2tYzK7y0oHGjFu9xsjD3fnjy4&code_challenge_method=S256&client_id=etna-app&response_type=code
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
keycloak-1  | 2026-12-12 22:09:15,657 WARN  [org.keycloak.events] (executor-thread-1) type="LOGIN_ERROR", realmId="d239d6de-f60f-42f8-b580-dc6d76a3fac0", realmName="etna", clientId="etna-app", userId="null", ipAddress="172.18.0.1", error="invalid_redirect_uri", redirect_uri="http://localhost:8121/callback"
```

Keycloak only sends the code to the `redirectUris` written into our realm,
that's why this field must be exact.

Go back to http://localhost:8120, click again on the button, and this time
log in with `jean` / `password` and `Sign In`. Keycloak sends you back to our
app, and the address bar had our answer for a short moment:

```txt
http://localhost:8120/callback?state=FSMT5QZtv5JA3pRwqyUmDyymMO5hP9U2qbqE5ZuSBeA&session_state=IF6Ec6Q5d93JYbJchJwRRijr&iss=http%3A%2F%2Flocalhost%3A8180%2Frealms%2Fetna&code=7a142d96-2938-a591-4453-f646700c9a17.IF6Ec6Q5d93JYbJchJwRRijr.2730e427-76b2-4454-b818-92f25c49d08f
```

Here is the answer of Keycloak: our `state`, the `iss` of the provider, and
the `code`. This code is not a token, it's a ticket that our server exchanged,
once, against the tokens. And our page says:

```txt
hello Jean Dupont (jean@etna.local)
```

That's the benefit: our app never saw the password of `jean`, it only
received a signed proof of who he is.

#### Look at the tokens

The terminal of the app shows what we logged, first the content of the
`id_token`, the OpenID Connect part:

```txt
{
  exp: 1797113656,
  iat: 1797113356,
  auth_time: 1797113355,
  jti: '17f75bd6-fdb9-c3f9-d97b-31a1282db399',
  iss: 'http://localhost:8180/realms/etna',
  aud: 'etna-app',
  sub: '9efa8374-c295-484a-a254-08e099c1afcd',
  typ: 'ID',
  azp: 'etna-app',
  nonce: 'MKkp_CPNpyhm5Ja0o_lwE9VOngZgCKC7nuP_zIg6sh8',
  sid: 'IF6Ec6Q5d93JYbJchJwRRijr',
  at_hash: '8qA1gWlvY6iL5d_Ynuh7YQ',
  acr: '1',
  email_verified: false,
  name: 'Jean Dupont',
  preferred_username: 'jean',
  given_name: 'Jean',
  family_name: 'Dupont',
  email: 'jean@etna.local'
}
```

- `iss`, who signed it, our `issuer`.
- `aud`, for who it is, our `client_id`: a token made for another app must be
  refused.
- `sub`, the id of `jean` into Keycloak, it never changes, it's what you store
  into your database to recognize him.
- `iat` and `exp`, its creation and its expiration, 5 minutes later.
- `nonce`, the one of our session.
- `name`, `email`..., the user, thanks to the `profile` and `email` scopes.

The library checked the `iss`, the `aud`, the `exp`, the `nonce` and the
signature for us before giving us this. Then, the `access_token`, the OAuth 2.0
part (cut here):

```txt
access_token eyJhbGciOiJSUzI1NiIsInR5cCIgOiAiSldUIiwia2lkIiA6ICJQVkFLTF9IQUg3cDBaUlQtaVNkeTBiUFFNZkZFNjUzclVXMkpPRm90Wi1vIn0.eyJleHAiOjE3OTcxMTM2NTYsImlh...
```

It's a key to call an API in the name of `jean`, and Keycloak has one: the
`userinfo_endpoint`. Copy your `access_token` and send it into the
`Authorization` header:

```shell
curl http://localhost:8180/realms/etna/protocol/openid-connect/userinfo -H "Authorization: Bearer <your access_token>"
```

```json
{"sub":"9efa8374-c295-484a-a254-08e099c1afcd","email_verified":false,"name":"Jean Dupont","preferred_username":"jean","given_name":"Jean","family_name":"Dupont","email":"jean@etna.local"}
```

Without the header, Keycloak answers `401 Unauthorized` with a
`WWW-Authenticate: Bearer realm="etna"` header. The token lives `300`
seconds, if it's expired open http://localhost:8120/login to get a new one.

That's delegated authorization: our app calls an API as `jean`, and never saw
his password.

#### Get hacked

So, what are all those checks for ? Let's call our callback ourselves, with a
code and a state that don't come from our login (and the `iss` that Keycloak
adds to its answers, the library wants it too):

```shell
curl -w "%{http_code}\n" "http://localhost:8120/callback?code=stolen&state=whatever&iss=http://localhost:8180/realms/etna"
```

```txt
Forbidden403
```

Refused, and the terminal of the app tells why:

```txt
OAUTH_INVALID_RESPONSE unexpected "state" response parameter encountered
```

Without the `state` check, an attacker could send you a link to our callback
with its own code, and you would be logged in our app as him without noticing
it. Keep in mind that the validation of the `id_token` is the step you must
**NEVER** skip: the signature (or `https` to the provider), the `iss`, the
`aud`, the `exp` and the `nonce`, otherwise anybody can be anybody. It's
exactly the cookie of the JWT workshop: whoever can change the token between
the provider and us decides who is logged.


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

Why use it ? The user already has a Google account, so there is no new
password and no sign-up form, and our app can trust an address that Google
already checked. The price is a dependency on Google: you need a Cloud project
and a consent screen, and Google decides who can log in.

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

>In the Google API Console, go to Menu > **Google Auth platform** > **Branding**.
>If you see a message that says **Google Auth platform not configured yet**,
>click **Get Started**, then fill the app name, the support email, the audience
>and the contact email.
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

Google refuses the `http` URLs, except for `localhost`, so ours is accepted:

>Redirect URIs must use the HTTPS scheme, not plain HTTP. Localhost URIs
>(including localhost IP address URIs) are exempt from this rule.
>
>https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation

Click `Create`, and Google gives you the client ID and the client secret. You
can find them again later: click the name of your client or its pencil icon,
they are at the top of the page, the doc says it
[here](https://developers.google.com/identity/openid-connect/openid-connect#getcredentials).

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
