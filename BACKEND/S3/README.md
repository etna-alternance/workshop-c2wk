# Cheat sheet for S3

## Garage

### Preamble

S3 (Simple Storage Service) is the object storage service of Amazon, and by
extension the name of its HTTP API: it can handle unstructured data such as
photos, videos, log files, backups, and container images. This API became so
popular that it is now a de facto standard, a lot of storages speak it and the
same code works on all of them, you only change the address and the keys.

Why not simply write the files on the disk of our API ? Because an API is not
the place to keep anything: into a container the files disappear with it, if we
launch a second copy to handle more users each copy has its own disk and doesn't
see the files of the other, and a database is not made to keep videos of 2 GB.
"Object storage" is a separate service that only keeps files: we send them over
HTTP, it keeps them into `buckets` (basically big folders), and every copy of
the API talks to the same one. The price: one more service to run and to
protect, and every file goes through the network. With only one server and a few
files, the disk is enough.

[Garage](https://garagehq.deuxfleurs.fr/) is one open source server that
speaks S3, light enough to run on a laptop or on a few old machines. It's also
made in France: by [Deuxfleurs](https://deuxfleurs.fr/), an association that
describes itself with "fabriquons un internet convivial" (let's build a
friendly internet), and the development of Garage was funded by the European
program NGI and the NLnet foundation. Small team, public money, free software, a
big up to them !

>[!NOTE]
>You may know [MinIO](https://github.com/minio/minio), the usual choice for
>this kind of workshop, but its community edition is not maintained anymore:
>no more official image, and the repository was archived on April 25, 2026
>with the notice "THIS REPOSITORY IS NO LONGER MAINTAINED".

In this workshop we will launch a Garage with Docker, create a bucket and a
key, and write a `Node.JS` API with the official AWS SDK to send, list and
download files, to finish with a link that expires after `60` seconds.

### Workshop

Let's look into the [quick start](https://garagehq.deuxfleurs.fr/documentation/quick-start/)
of Garage to find how to launch it, the first thing to write is its
configuration file, and here is what the doc says about it:

>Note that this kind of deployment should not be used in production,
>as it provides no redundancy for your data!
>
>https://garagehq.deuxfleurs.fr/documentation/quick-start/

Fine, it's a workshop, one node is all we need. The doc gives a `garage.toml`
with a lot of options, and a `docker run` using the image `dxflrs/garage`.
Let's cut what we don't need (the website feature, the domain names) and keep
the few lines that matter:

```toml
# garage.toml
metadata_dir = "/data/meta"
data_dir = "/data/data"
db_engine = "sqlite"

replication_factor = 1

rpc_bind_addr = "[::]:3901"

[s3_api]
s3_region = "garage"
api_bind_addr = "[::]:3900"

[admin]
api_bind_addr = "[::]:3903"
```

`metadata_dir` and `data_dir` are where Garage keeps its database and the
content of the files, both under `/data` that will be a volume, and with
`replication_factor = 1` every file is stored once, we have only one node.
`3900` is the port of the S3 API (the one our code will call), `3901` the port
used between the nodes of a cluster and `3903` the admin API. Garage doesn't
have real regions, but S3 clients need one, so `s3_region` is the `garage` we
will give to our code later.

The configuration also needs secrets (`rpc_secret` and `admin_token`) that the
doc generates with `openssl`. Garage can read them from the environment, so
they don't have to be into the file, let's generate them into a `.env` file:

```shell
cat > .env <<EOF
GARAGE_RPC_SECRET=$(openssl rand -hex 32)
GARAGE_ADMIN_TOKEN=$(openssl rand -base64 32)
EOF
```

And a `.gitignore` next to it, because this file will contain the keys of our
storage, **NEVER COMMIT IT**:

```shell
printf ".env\nnode_modules\n" > .gitignore
```

Now the `compose.yml`:

```yaml
services:
  garage:
    image: dxflrs/garage:v2.6.0
    ports:
      - "127.0.0.1:3900:3900"
      - "127.0.0.1:3903:3903"
    environment:
      GARAGE_RPC_SECRET: ${GARAGE_RPC_SECRET}
      GARAGE_ADMIN_TOKEN: ${GARAGE_ADMIN_TOKEN}
    volumes:
      - ./garage.toml:/etc/garage.toml
      - data:/data

volumes:
  data:
```

We use the official `image` with the version pinned, and `ports` opens the S3
API and the admin API, only for our machine (`127.0.0.1`), `3901` stays inside
Docker. Docker Compose reads our
`.env` and gives the secrets to Garage through `environment`. Into `volumes`,
`/etc/garage.toml` is the place where Garage looks for its configuration, and
`/data` is kept into a Docker volume, so our files survive if the container is
removed.

Now you can launch your Garage !

```shell
docker compose up -d
```

#### Create a bucket

The `garage` command is inside the container, so let's make an alias for it
(the `RUST_LOG` part is only to hide the logs of the tool):

```shell
alias garage="docker compose exec -e RUST_LOG=warn garage /garage"
```

```shell
garage status
```

>[!NOTE]
>If you launch it right after the `docker compose up` you can get `Unable to
>read node key`, Garage is just starting, wait 3 seconds and try again.

```txt
==== HEALTHY NODES ====
ID                Hostname      Address          Tags  Zone  Capacity          DataAvail  ResyncQueue  Version
11d8b0c2059b9048  35236d3cc01f  172.18.0.2:3901              NO ROLE ASSIGNED             0            v2.6.0
```

Garage is alive, tho look at the `NO ROLE ASSIGNED`. A Garage is made to be a
cluster of machines, and it doesn't know yet where it can store the data. The
doc calls it the layout, we have to tell Garage how much space each node has and
in which zone (datacenter) it is. Here is what it says:

>```
>garage layout assign -z dc1 -c 1G <node_id>
>```
>
>where `<node_id>` corresponds to the identifier of the node shown by `garage
>status` (first column). You can enter simply a prefix of that identifier.
>
>https://garagehq.deuxfleurs.fr/documentation/quick-start/

Take the first characters of your own `ID` (here `11d8`), assign the layout
(the capacity is ignored for a single node, we put `1G`) and apply it:

```shell
garage layout assign -z dc1 -c 1G 11d8
garage layout apply --version 1
```

```txt
...
New cluster layout with updated role assignment has been applied in cluster.
Data will now be moved around between nodes accordingly.
```

>[!WARNING]
>Without a layout, creating a bucket fails with `Error: CreateBucket returned
>InternalError (500): Internal error: Layout not ready`.

Now we can create the bucket:

```shell
garage bucket create etna-workshop
```

```txt
==== BUCKET INFORMATION ====
Bucket:          9db9e350bee54137967c80055e31b39344d1acccbd348a17ec23d6f498f728d7
Created:         2026-12-10 11:00:18.307 +00:00

Size:            0 B (0 B)
Objects:         0

Website access:  false

Global alias:    etna-workshop

==== KEYS FOR THIS BUCKET ====
Permissions  Access key    Local aliases
```

Our bucket exists, tho nobody can use it: in Garage the access is given to a
key, and the key is allowed on each bucket. Let's create one, and allow it to
read, write and own our bucket, as the doc does for its NextCloud example:

```shell
garage key create etna-key
garage bucket allow --read --write --owner etna-workshop --key etna-key
```

The first command prints the key, the second one prints the bucket again, now
with the line `RWO` (read, write, owner) for our key:

```txt
==== ACCESS KEY INFORMATION ====
Key ID:              GKb3bc0c2726834b9e58f8e339
Key name:            etna-key
Secret key:          456c13b918c439a9c782a53e668be8663ad90146038e0f02fd7bfa9518e6f588
Created:             2026-12-10 11:00:18.415 +00:00
Validity:            valid
Expiration:          never

Can create buckets:  false

==== BUCKETS FOR THIS KEY ====
Permissions  ID  Global aliases  Local aliases
```

```txt
==== KEYS FOR THIS BUCKET ====
Permissions  Access key                            Local aliases
RWO          GKb3bc0c2726834b9e58f8e339  etna-key
```

The `Secret key` is the password of our storage, we will not copy it by hand.
Garage can print the key in the format of the AWS tools, and it's exactly the
format of a `.env` file:

```shell
garage key export-env etna-key >> .env
```

```txt
AWS_ACCESS_KEY_ID=GKb3bc0c2726834b9e58f8e339
AWS_SECRET_ACCESS_KEY=456c13b918c439a9c782a53e668be8663ad90146038e0f02fd7bfa9518e6f588
AWS_DEFAULT_REGION='garage'
```

#### Send a file

Let's initialize the Node.JS project and install what we need in one go:

```shell
npm init -y
npm pkg set type=module
npm i express @aws-sdk/client-s3
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` lets us use
`import`, and the last line installs [Express](https://expressjs.com/) and the
official SDK of Amazon, [AWS SDK for JavaScript v3](https://github.com/aws/aws-sdk-js-v3).
Garage speaks S3, so we don't need a library of Garage.

At the top of the project let's create a `storage.js` file:

```js
// storage.js
import { S3Client } from '@aws-sdk/client-s3'

export const BUCKET = 'etna-workshop'

// the keys are not here, the SDK reads AWS_ACCESS_KEY_ID and
// AWS_SECRET_ACCESS_KEY from the environment
export const storage = new S3Client({
    endpoint: 'http://localhost:3900',  // where is Garage, the port of the S3 API
    region: 'garage',                   // our s3_region
    forcePathStyle: true,               // /etna-workshop/hello.txt and not etna-workshop.localhost
})
```

We've defined here the client with the values of our `garage.toml`. The keys
are not into the code, the SDK finds by itself the `AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY` of the environment, that is why we exported them with
the right names. About `forcePathStyle`, by default Amazon puts the bucket into
the domain name (`bucket.s3.amazonaws.com`), which doesn't work with
`localhost`, so we ask to put it in the path of the url instead.

Now let's create a `server.js` file with a route to send a file:

```js
// server.js
import express from 'express'
import { PutObjectCommand } from '@aws-sdk/client-s3'

import { storage, BUCKET } from './storage.js'

const app = express()
const port = process.env.PORT || 8080

app.put('/files/:name', async (req, res) => {
    await storage.send(new PutObjectCommand({
        Bucket: BUCKET,
        Key: req.params.name,
        Body: req,
        ContentLength: Number(req.headers['content-length']),
    }))

    return res.sendStatus(201)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

The SDK works with commands: we build one (`PutObjectCommand`) and we give it
to `storage.send`. The interesting part is the `Body`:

```js
        Body: req,
        ContentLength: Number(req.headers['content-length']),
```

We give directly `req`, the request itself: the file goes from the client to
Garage through our API without being written on our disk, and it works the
same with a big video. The only thing is that S3 wants to know the size of a
stream before receiving it, so we take it from the header of the request.

Launch the server (`--env-file` gives our `.env` to `Node.JS`), and from another
terminal create a file and send it, the `-T` option of `curl` does a `PUT` with
the file as content:

```shell
node --env-file=.env server.js
```

```shell
echo "hello garage" > hello.txt
curl -T hello.txt http://localhost:8080/files/hello.txt
```

```txt
Created
```

#### List the files

Let's add a route to know what we have into the bucket, `ListObjectsV2Command`
goes into the import and the route before the `app.listen`:

```js
import { ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
```

```js
app.get('/files', async (req, res) => {
    const { Contents = [] } = await storage.send(new ListObjectsV2Command({ Bucket: BUCKET }))

    return res.status(200).json(Contents.map((file) => ({ name: file.Key, size: file.Size })))
})
```

S3 calls the name of a file its `Key`, and when the bucket is empty it doesn't
send `Contents` at all, that is why we have a default `[]`.

Relaunch the server (`CTRL+C` then the same command) and call it:

```shell
curl http://localhost:8080/files
```

```txt
[{"name":"hello.txt","size":13}]
```

#### Download a file

Same idea to get a file back, `GetObjectCommand` goes into the import too, and
we add this route:

```js
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
```

```js
app.get('/files/:name', async (req, res) => {
    try {
        const file = await storage.send(new GetObjectCommand({ Bucket: BUCKET, Key: req.params.name }))

        return file.Body.pipe(res)
    } catch (err) {
        return res.sendStatus(404)
    }
})
```

`file.Body` is a stream, and `.pipe(res)` sends it into the answer as it
arrives, it's the opposite way of our `PutObjectCommand`. If the file doesn't
exist the SDK throws an error, so we answer a `404`.

Relaunch the server and get our file:

```shell
curl http://localhost:8080/files/hello.txt
```

```txt
hello garage
```

#### Many APIs, same files

This is why we use a storage: the files are not into our API. Let's launch a
second copy of it, on another port, from another terminal:

```shell
PORT=8081 node --env-file=.env server.js
```

```shell
curl http://localhost:8081/files
```

```txt
[{"name":"hello.txt","size":13}]
```

The second API never received `hello.txt` and it sees it, tho the file was sent
through the first one. We can stop and relaunch an API, or start ten of them,
the files stay where they are, into Garage. You can stop this second copy with
`CTRL+C`.

#### A link that expires

For now every download goes through our API. But Garage has its own HTTP API
on the `3900` port, so why not ask the file directly to it ?

```shell
curl http://localhost:3900/etna-workshop/hello.txt
```

```txt
<?xml version="1.0" encoding="UTF-8"?><Error><Code>AccessDenied</Code><Message>Forbidden: Garage does not support anonymous access yet</Message><Resource>/etna-workshop/hello.txt</Resource><Region>garage</Region></Error>
```

`AccessDenied`, and it's a good thing: the bucket is private, only someone
with the keys can read it, and we will not give our keys to the clients.

What we can do is create a link signed with our keys, that works for one file
and for a limited time, they call it a presigned URL. The signing is done by
the `presigner` of the SDK:

```shell
npm i @aws-sdk/s3-request-presigner
```

Here is the whole `server.js` with a last route for it:

```js
// server.js
import express from 'express'
import {
    GetObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

import { storage, BUCKET } from './storage.js'

const app = express()
const port = process.env.PORT || 8080

app.put('/files/:name', async (req, res) => {
    await storage.send(new PutObjectCommand({
        Bucket: BUCKET,
        Key: req.params.name,
        Body: req,
        ContentLength: Number(req.headers['content-length']),
    }))

    return res.sendStatus(201)
})

app.get('/files', async (req, res) => {
    const { Contents = [] } = await storage.send(new ListObjectsV2Command({ Bucket: BUCKET }))

    return res.status(200).json(Contents.map((file) => ({ name: file.Key, size: file.Size })))
})

app.get('/files/:name', async (req, res) => {
    try {
        const file = await storage.send(new GetObjectCommand({ Bucket: BUCKET, Key: req.params.name }))

        return file.Body.pipe(res)
    } catch (err) {
        return res.sendStatus(404)
    }
})

app.get('/files/:name/link', async (req, res) => {
    const command = new GetObjectCommand({ Bucket: BUCKET, Key: req.params.name })
    const url = await getSignedUrl(storage, command, { expiresIn: 60 })

    return res.status(200).json({ url })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

`getSignedUrl` takes the client, the command that the link will be allowed to
do (here a `GetObjectCommand`, so only a download of this file) and the number
of seconds during which the link works, here `60`.

Relaunch the server and ask a link:

```shell
curl http://localhost:8080/files/hello.txt/link
```

```txt
{"url":"http://localhost:3900/etna-workshop/hello.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=GKb3bc0c2726834b9e58f8e339%2F20261210%2Fgarage%2Fs3%2Faws4_request&X-Amz-Date=20261210T110021Z&X-Amz-Expires=60&X-Amz-Signature=ed5171815027d5e51246eec6358d33ef4955f120b2090cb6e340466dc0a6d220&X-Amz-SignedHeaders=host&x-amz-checksum-mode=ENABLED&x-id=GetObject"}
```

It's a really long long long url, but it's the same as the one that was
refused, with a signature at the end (`X-Amz-Signature`) and its lifetime
(`X-Amz-Expires=60`). The client downloads the file directly from Garage, our
API only gave the link.

>[!NOTE]
>The `X-Amz` prefix comes from Amazon, Garage speaks the same language as
>Amazon S3. Everything that we did here works the same on S3 and on every
>storage that is "S3 compatible", you only change the `endpoint`, the region
>and the keys.

Put this url into a `curl`, keep the quotes around it because of the `&`:

```shell
curl "<the-url>"
```

It works. Wait one minute and do it again:

```txt
<?xml version="1.0" encoding="UTF-8"?><Error><Code>InvalidRequest</Code><Message>Bad request: Date is too old</Message><Resource>/etna-workshop/hello.txt</Resource><Region>garage</Region></Error>
```

And if you see `Date is too old`, ask a new link and just open it into your
browser !

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
