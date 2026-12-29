# Cheat sheet for Vault

## Vault

### Preamble

[HashiCorp Vault](https://www.vaultproject.io/) is a tool to store and give
secrets (passwords, tokens, keys) with a control of who can read what. Beyond
storing, it can also create and change the passwords of other systems by
itself, a PostgreSQL for example, that's what we call a secrets engine.

A password written in clear into the config of an application is copied into
the git history, onto every machine and into every head of the team, and it
never changes, because changing it means to edit the config and restart
everything. A leaked password stays valid for years. With Vault the password is
not into the code anymore: the application asks it with a token that can read
only what it needs, and Vault changes the password by itself, so a leaked one is
dead after a few minutes. The price: one more service that everything depends
on (if Vault is down, nobody gets a password), tokens to protect, and an
application that must accept a password that changes under its feet.

In this workshop we will launch a PostgreSQL and a Vault with Docker, write a
small `Node.JS` API that reads and writes notes into PostgreSQL, then let Vault
change the password of the database user every `1` minute, and make the API
follow it.

### Workshop

Let's write a `compose.yml` file with the two services, PostgreSQL with our
usual user and Vault from its [Docker Hub page](https://hub.docker.com/r/hashicorp/vault):

```yaml
services:
  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_USER: etna-admin
      POSTGRES_PASSWORD: etna-password
    volumes:
      - db-data:/var/lib/postgresql

  vault:
    image: hashicorp/vault:2.0
    cap_add:
      - IPC_LOCK
    environment:
      VAULT_DEV_ROOT_TOKEN_ID: etna-root-token
      VAULT_ADDR: http://127.0.0.1:8200
      VAULT_TOKEN: etna-root-token

volumes:
  db-data:
```

- `VAULT_DEV_ROOT_TOKEN_ID`, without any argument the image starts Vault in
  `dev` mode, it's unsealed (= open, a real Vault starts locked), in memory, and
  the root token is the one we choose here.
- `VAULT_ADDR` and `VAULT_TOKEN` are read by the `vault` command line, so we
  don't have to type them each time when we use it from the container.
- `IPC_LOCK` is asked by the image to forbid the memory to go into the swap.

>[!WARNING]
>The `dev` mode and a root token written in a file, **ONLY IN LOCAL STATE**.

Now you can launch them !

```shell
docker compose up -d
```

#### Create the table

Our API will not use the admin account, it will have its own user, `app`, that
owns a `notes` table. We use `psql` that is already into the container (if it
answers `No such file or directory`, PostgreSQL is still starting, try again):

```shell
docker compose exec db psql -U etna-admin \
  -c "CREATE USER app PASSWORD 'app-password'" \
  -c "CREATE TABLE notes (id SERIAL PRIMARY KEY, text TEXT NOT NULL)" \
  -c "ALTER TABLE notes OWNER TO app"
```

```txt
CREATE ROLE
CREATE TABLE
ALTER TABLE
```

#### Define the API

Let's initialize the Node.JS project and install [Express](https://expressjs.com/)
and [node-postgres](https://node-postgres.com/):

```shell
npm init -y
npm pkg set type=module
npm i express pg
```

`npm pkg set type=module` lets us use `import`, and the last line installs the
two packages we need.

>[!WARNING]
>`npm init -y` fails with `Invalid name` into a folder with a special char in
>its name (like `+`), so run it into a plainly named folder.

Then at the top of the project let's create a `server.js` file, the password of
`app` is written in clear into it:

```js
// server.js
import express from 'express'
import pg from 'pg'

const app = express()
const port = process.env.PORT || 8080

app.use(express.json())

const pool = new pg.Pool({
    host: process.env.DB_HOST,
    user: 'app',
    password: 'app-password',
    database: 'etna-admin',
})

app.get('/notes', async (req, res) => {
    const result = await pool.query('SELECT * FROM notes ORDER BY id')

    return res.status(200).json(result.rows)
})

app.post('/notes', async (req, res) => {
    if (!req.body?.text) return res.sendStatus(400)

    const result = await pool.query('INSERT INTO notes (text) VALUES ($1) RETURNING *', [req.body.text])

    return res.status(201).json(result.rows[0])
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

We've defined here a `GET /notes` route that reads all the notes and a
`POST /notes` route that adds one, the `$1` is a parameter given by `pg`, so
the text never goes into the SQL itself. The database user is `app`, and its
password is right there for everybody that opens the file (or the git
history...).

The API will run into Docker too, so it can reach the database with its name
`db`. Let's copy the `Dockerfile` of our other micro-services:

```dockerfile
FROM node:26-alpine

WORKDIR /app

COPY package.json .

RUN npm i

COPY server.js .

EXPOSE 8080

CMD ["node", "server.js"]
```

And add the `api` service into the `compose.yml`, just before the `volumes`:

```yaml
  api:
    build: .
    environment:
      DB_HOST: db
    ports:
      - "8080:8080"
    depends_on:
      - db
```

Let's launch it and try it:

```shell
docker compose up -d --build
```

```shell
curl -w "\n" -X POST localhost:8080/notes -H "content-type: application/json" -d '{"text":"hello"}'
curl -w "\n" localhost:8080/notes
```

```txt
{"id":1,"text":"hello"}
[{"id":1,"text":"hello"}]
```

It works, tho the password never changes. Let's put Vault in front of it.

#### Enable the database secrets engine

Let's look into the [documentation of the PostgreSQL database secrets engine](https://developer.hashicorp.com/vault/docs/secrets/databases/postgresql):

>PostgreSQL is one of the supported plugins for the database secrets engine.
>This plugin generates database credentials dynamically based on configured
>roles for the PostgreSQL database.

>```shell
>vault secrets enable database
>
>vault write database/config/my-postgresql-database \
>    plugin_name="postgresql-database-plugin" \
>    allowed_roles="my-role" \
>    connection_url="postgresql://{{username}}:{{password}}@localhost:5432/database-name" \
>    username="vaultuser" \
>    password="vaultpass"
>```
>
>https://developer.hashicorp.com/vault/docs/secrets/databases/postgresql

The `vault` command line is into the `vault` container, so let's make an alias
to call it with `docker compose exec`, it works only into your current terminal:

```shell
alias vault='docker compose exec -T vault vault'
```

Now we can enable the engine:

```shell
vault secrets enable database
```

```txt
Success! Enabled the database secrets engine at: database/
```

Then we tell Vault how to connect to our PostgreSQL, with the values of our
`compose.yml`: the host is `db` and not `localhost`, and we use `etna-admin`
because Vault needs an account that is allowed to change the password of other
users:

```shell
vault write database/config/postgres \
    plugin_name=postgresql-database-plugin \
    allowed_roles=app \
    connection_url="postgresql://{{username}}:{{password}}@db:5432/etna-admin?sslmode=disable" \
    username=etna-admin \
    password=etna-password
```

```txt
Success! Data written to: database/config/postgres
```

We've defined here a connection named `postgres`, the `{{username}}` and
`{{password}}` are filled by Vault itself with the last two lines, and
`allowed_roles` is the list of the roles that may use this connection.

#### Rotate the password every minute

The same page has a part about the rotation, and the
[database secrets engines page](https://developer.hashicorp.com/vault/docs/secrets/databases)
shows the two ways to do it:

>Static roles are a 1-to-1 mapping of Vault roles to usernames in a database.
>With static roles, Vault stores and automatically rotates passwords for the
>associated database user based on a configurable period of time or rotation
>schedule.

>The database secrets engine generates database credentials dynamically based
>on configured roles. [...] By default, TTL is 1 hour and max TTL is 24 hours.

We take the **static role** with `rotation_period`: we want "a password that is
rotating", so the user `app` stays the same and only its password changes,
with the dynamic ones Vault would create a new user each time (with a `1m` TTL)
and the table would have to be owned by an user that disappears.

```shell
vault write database/static-roles/app \
    db_name=postgres \
    username=app \
    rotation_period=1m
```

```txt
Success! Data written to: database/static-roles/app
```

Let's read the credentials of the role:

```shell
vault read database/static-creds/app
```

```txt
Key                    Value
---                    -----
last_vault_rotation    2026-12-09T15:57:52.705385357Z
password               qgtni-iQcF8Gt-rruHxA
rotation_period        1m
ttl                    1m
username               app
```

The password is not `app-password` anymore, Vault changed it as soon as the
role was created. The `ttl` is the time left before the next rotation. Let's
keep the current password in a variable, wait a bit more than `1` minute, and
read again:

```shell
OLD=$(vault read -field=password database/static-creds/app)
sleep 65
vault read database/static-creds/app
```

```txt
Key                    Value
---                    -----
last_vault_rotation    2026-12-09T15:58:52.53020027Z
password               4jjqE-KTgitcSD3-jrRA
rotation_period        1m
ttl                    50s
username               app
```

The password changed by itself. Let's prove that the old one is really refused
by PostgreSQL, using `psql` with `-h db` to go through the network (from the
inside, the local connections are trusted):

```shell
docker compose exec -e PGPASSWORD=$OLD db psql -h db -U app -d etna-admin -c "SELECT 1"
```

```txt
psql: error: connection to server at "db" (172.21.0.3), port 5432 failed: FATAL:  password authentication failed for user "app"
```

And it's also the end of our API, the password written into it is dead (a
connection already open keeps working until the API closes it, so let's restart
it to see it now):

```shell
docker compose restart api
sleep 3
curl localhost:8080/notes | grep error
```

```txt
<pre>error: password authentication failed for user &quot;app&quot;<br> ...
```

#### Give a token to the API

The API has to ask Vault for the password, and to do it Vault wants a token. A
token has a policy that tells what it can do, so let's write one that can only
read the credentials of our role:

```shell
vault policy write api - <<EOF
path "database/static-creds/app" {
    capabilities = ["read"]
}
EOF
```

```txt
Success! Uploaded policy: api
```

Then create a token with this policy and put it into a `.env` file, that
`docker compose` reads by itself:

```shell
echo "API_TOKEN=$(vault token create -policy=api -field=token)" > .env
printf ".env\nnode_modules\n" > .gitignore
```

Let's pass it to the API into the `compose.yml`, the `api` service becomes:

```yaml
  api:
    build: .
    environment:
      DB_HOST: db
      VAULT_ADDR: http://vault:8200
      VAULT_TOKEN: ${API_TOKEN}
    ports:
      - "8080:8080"
    depends_on:
      - db
      - vault
```

>[!WARNING]
>Never give the root token to an application, it can do everything in Vault:
>**NEVER**, and the `.env` file never goes into git, **ONLY IN LOCAL STATE**.
>This token is now the secret to protect: by default it lives `32` days, and it
>can read the password of the moment. Tho it can do only that, and we can revoke
>it without touching the database.

#### Read the password from Vault

Let's change the `server.js` to ask Vault. We use the API of Vault with the
`fetch` of Node.JS, `GET /v1/database/static-creds/app` with the token into the
`X-Vault-Token` header, and the `pool` is built with the answer. But we know
that Vault changes the password every minute, so asking only at the startup is
not enough: when PostgreSQL answers the code `28P01` (invalid password) we ask
Vault again, we build a new pool and we replay the query once. Replace the
`pool` with this:

```js
// ask Vault for the current password of the `app` database user
const getCredentials = async () => {
    const res = await fetch(`${process.env.VAULT_ADDR}/v1/database/static-creds/app`, {
        headers: { 'X-Vault-Token': process.env.VAULT_TOKEN },
    })
    const { data } = await res.json()

    return data
}

// build a pool with the credentials Vault gives right now
const createPool = async () => {
    const { username, password } = await getCredentials()

    return new pg.Pool({ host: process.env.DB_HOST, user: username, password, database: 'etna-admin' })
}

let pool = await createPool()

// run a query, if the password was rotated (28P01) ask Vault again and retry once
const query = async (sql, params) => {
    try {
        return await pool.query(sql, params)
    } catch (err) {
        if (err.code !== '28P01') throw err

        pool = await createPool()

        return await pool.query(sql, params)
    }
}
```

And in the two routes `pool.query(` is replaced by `query(`:

```js
app.get('/notes', async (req, res) => {
    const result = await query('SELECT * FROM notes ORDER BY id')

    return res.status(200).json(result.rows)
})

app.post('/notes', async (req, res) => {
    if (!req.body?.text) return res.sendStatus(400)

    const result = await query('INSERT INTO notes (text) VALUES ($1) RETURNING *', [req.body.text])

    return res.status(201).json(result.rows[0])
})
```

No password into the code anymore.

>[!NOTE]
>This is the job of [Vault Agent](https://developer.hashicorp.com/vault/docs/agent-and-proxy/agent)
>too: a small process next to the application that asks Vault and renders the
>credentials into a file, but our few lines are enough here.

Let's launch it and wait through two rotations, it must work every time:

```shell
docker compose up -d --build api
sleep 3
curl -w "\n" localhost:8080/notes
sleep 65
curl -w "\n" localhost:8080/notes
sleep 65
curl -w "\n" -X POST localhost:8080/notes -H "content-type: application/json" -d '{"text":"after"}'
```

```txt
[{"id":1,"text":"hello"}]
[{"id":1,"text":"hello"}]
{"id":2,"text":"after"}
```

The password changed twice under the API and nobody noticed, now you can
watch it live with `vault read database/static-creds/app` while calling
`curl localhost:8080/notes` !

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
