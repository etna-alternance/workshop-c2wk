# Cheat sheet for MinIO

## MinIO

### Preamble

MinIO is an object storage system, compatible with the Amazon S3 cloud storage
service: it can handle unstructured data such as photos, videos, log files,
backups, and container images.

"Object storage" means that we don't put the files on the disk of our server
anymore, we send them over HTTP to a service that keeps them into `buckets`
(basically big folders). The API can be removed, launched 3 times or moved,
the files are safe somewhere else.

In this workshop we will launch a MinIO with Docker, create a bucket, and
write a `Node.JS` API to send, list and download files, to finish with a link
that expires after `60` seconds.

### Workshop

Let's look into the [MinIO repository](https://github.com/minio/minio) to find
how to launch it, and here is what the README says:

>**Important:** The MinIO community edition is now distributed as source code
>only. We will no longer provide pre-compiled binary releases for the community
>version.
>
>https://github.com/minio/minio#source-only-distribution

So there is no official image to pull anymore, tho don't panic, they give the
command to install it from the source just under:

```shell
go install github.com/minio/minio@latest
```

MinIO is written in Go and we don't want to install Go on our machine, so
let's run this command into a `Dockerfile`:

```dockerfile
FROM golang:1.27-alpine AS build

RUN go install github.com/minio/minio@latest

FROM alpine:3.24

COPY --from=build /go/bin/minio /usr/bin/minio

ENTRYPOINT ["minio"]
```

We've defined here two steps: the first one uses an image with Go to build the
`minio` binary, the second one is an empty `alpine` where we only copy this
binary. The final image doesn't contain Go, only MinIO.

Now we need the command to launch the server, it's also into the README of the
repository:

```shell
docker run -p 9000:9000 -p 9001:9001 myminio:minio server /tmp/minio --console-address :9001
```

Let's write the same thing into a `compose.yml` file, with our own user and
password:

```yaml
services:
  minio:
    build: .
    command: server /data --console-address ":9001"
    ports:
      - "9000:9000"
      - "9001:9001"
    environment:
      MINIO_ROOT_USER: etna-admin
      MINIO_ROOT_PASSWORD: etna-password
    volumes:
      - data:/data

volumes:
  data:
```

- `build: .`, we use our `Dockerfile` instead of an image.
- `command`, launch the server and keep the files into `/data`.
- `9000` is the port of the API (the one our code will call), `9001` is the
  port of the web interface.
- `MINIO_ROOT_USER` and `MINIO_ROOT_PASSWORD`, the admin account.
- `volumes`, `/data` is kept into a Docker volume, so our files survive if the
  container is removed.

Now you can launch your MinIO !

```shell
docker compose up -d --build
```

>[!NOTE]
>The first build takes a few minutes, it downloads and compiles the whole
>MinIO. It's only the first time, the next launches are instant.

You can check if MinIO is alive using this command:

```shell
curl -I http://localhost:9000/minio/health/live
```

```txt
HTTP/1.1 200 OK
```

#### Create a bucket

Initialize the Node.JS project creating the `package.json`:

```shell
npm init -y
npm pkg set type=module
```

MinIO has an official package for JavaScript, [minio-js](https://github.com/minio/minio-js),
named `minio` on npm, let's install it with [Express](https://expressjs.com/)
that we will need just after:

```shell
npm i express minio
```

At the top of the project let's create a `storage.js` file:

```js
// storage.js
import * as Minio from 'minio'

export const BUCKET = 'workshop'

export const storage = new Minio.Client({
    endPoint: 'localhost',          // where is MinIO
    port: 9000,                     // the port of the API
    useSSL: false,                  // http and not https
    accessKey: 'etna-admin',        // our MINIO_ROOT_USER
    secretKey: 'etna-password',     // our MINIO_ROOT_PASSWORD
})

if (!await storage.bucketExists(BUCKET)) {
    await storage.makeBucket(BUCKET)
    console.log('bucket', BUCKET, 'created')
}
```

We've defined here the client with the values of our `compose.yml`, and the
last lines are creating our bucket, here `workshop`, only if it doesn't exist
yet. Let's launch it:

```shell
node storage.js
```

```txt
bucket workshop created
```

>[!WARNING]
>The keys are into the code here, **ONLY IN LOCAL STATE**, real ones come from
>the environment and are never committed.

You can open http://localhost:9001 and log in with our user and password, the
`workshop` bucket is here, empty for now.

#### Send a file

Now let's create a `server.js` file with a route to send a file:

```js
// server.js
import express from 'express'

import { storage, BUCKET } from './storage.js'

const app = express()
const port = process.env.PORT || 8080

app.put('/files/:name', async (req, res) => {
    await storage.putObject(BUCKET, req.params.name, req)

    return res.sendStatus(201)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

The interesting part is this line:

```js
    await storage.putObject(BUCKET, req.params.name, req)
```

`putObject` takes the bucket, the name that the file will have into it, and
the content. We give it directly `req`, the request itself: the file goes from
the client to MinIO through our API without being written on our disk, and it
works the same with a big video.

Launch the server, and from another terminal create a file and send it, the
`-T` option of `curl` does a `PUT` with the file as content:

```shell
node server.js
```

```shell
echo "hello minio" > hello.txt
curl -T hello.txt http://localhost:8080/files/hello.txt
```

```txt
Created
```

Reload the web interface, our `hello.txt` is into the bucket.

#### List the files

Let's add a route to know what we have into the bucket, into the `server.js`
before the `app.listen`:

```js
app.get('/files', async (req, res) => {
    const files = []

    for await (const file of storage.listObjects(BUCKET)) {
        files.push({ name: file.name, size: file.size })
    }

    return res.status(200).json(files)
})
```

`listObjects` doesn't give an array but a stream, the files arrive one by one
(there can be millions of them into a bucket), that's why we use a
`for await` to fill our own array.

Relaunch the server (`CTRL+C` then `node server.js`) and call it:

```shell
curl http://localhost:8080/files
```

```txt
[{"name":"hello.txt","size":12}]
```

#### Download a file

Same idea to get a file back, add this route:

```js
app.get('/files/:name', async (req, res) => {
    try {
        const file = await storage.getObject(BUCKET, req.params.name)

        return file.pipe(res)
    } catch (err) {
        return res.sendStatus(404)
    }
})
```

`getObject` gives a stream too, and `file.pipe(res)` sends it into the answer
as it arrives, it's the opposite way of our `putObject`. If the file doesn't
exist MinIO throws an error, so we answer a `404`.

Relaunch the server and get our file:

```shell
curl http://localhost:8080/files/hello.txt
```

```txt
hello minio
```

#### A link that expires

For now every download goes through our API. Tho, MinIO has its own HTTP API
on the `9000` port, so why not ask the file directly to it ?

```shell
curl http://localhost:9000/workshop/hello.txt
```

```txt
<?xml version="1.0" encoding="UTF-8"?>
<Error><Code>AccessDenied</Code><Message>Access Denied.</Message><Key>hello.txt</Key><BucketName>workshop</BucketName><Resource>/workshop/hello.txt</Resource><RequestId>18E85AFF197443AE</RequestId><HostId>dd9025bab4ad464b049177c95eb6ebf374d3b3fd1af9251148b658df7ac2e3e8</HostId></Error>
```

`Access Denied`, and it's a good thing: the bucket is private, only someone
with the keys can read it, and we will not give our keys to the clients.

What we can do is create a link signed with our keys, that works for one file
and for a limited time, they call it a presigned URL. Here is the whole
`server.js` with a last route for it:

```js
// server.js
import express from 'express'

import { storage, BUCKET } from './storage.js'

const app = express()
const port = process.env.PORT || 8080

app.put('/files/:name', async (req, res) => {
    await storage.putObject(BUCKET, req.params.name, req)

    return res.sendStatus(201)
})

app.get('/files', async (req, res) => {
    const files = []

    for await (const file of storage.listObjects(BUCKET)) {
        files.push({ name: file.name, size: file.size })
    }

    return res.status(200).json(files)
})

app.get('/files/:name', async (req, res) => {
    try {
        const file = await storage.getObject(BUCKET, req.params.name)

        return file.pipe(res)
    } catch (err) {
        return res.sendStatus(404)
    }
})

app.get('/files/:name/link', async (req, res) => {
    const url = await storage.presignedGetObject(BUCKET, req.params.name, 60)

    return res.status(200).json({ url })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

`presignedGetObject` takes the bucket, the name of the file and the number of
seconds during which the link works, here `60`.

Relaunch the server and ask a link:

```shell
curl http://localhost:8080/files/hello.txt/link
```

```txt
{"url":"http://localhost:9000/workshop/hello.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=etna-admin%2F20261115%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20261115T231503Z&X-Amz-Expires=60&X-Amz-SignedHeaders=host&X-Amz-Signature=be20704f809183c64ae20ad9185c2321de4ccd46e2a1ce551c4008685c2a7a79"}
```

It's a really long long long url, but it's the same as the one that was
refused, with a signature at the end (`X-Amz-Signature`) and its lifetime
(`X-Amz-Expires=60`). The client downloads the file directly from MinIO, our
API only gave the link.

>[!NOTE]
>The `X-Amz` prefix comes from Amazon, MinIO speaks the same language as
>Amazon S3. Everything that we did here works the same on S3 and on every
>storage that is "S3 compatible", you only change the `endPoint` and the keys.

Copy the url between quotes into a `curl`, it works. Wait one minute and do it
again:

```txt
<?xml version="1.0" encoding="UTF-8"?>
<Error><Code>AccessDenied</Code><Message>Request has expired</Message><Key>hello.txt</Key><BucketName>workshop</BucketName><Resource>/workshop/hello.txt</Resource><RequestId>18E85B1EC4D64039</RequestId><HostId>dd9025bab4ad464b049177c95eb6ebf374d3b3fd1af9251148b658df7ac2e3e8</HostId></Error>
```

And if you see `Request has expired`, ask a new link and just open it into
your browser !
