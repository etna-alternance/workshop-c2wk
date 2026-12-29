# Cheat sheet for Reverse Proxy

## Reverse proxy

### Preamble

A reverse proxy is a proxy server that appears to any client to be an ordinary
web server, but in reality merely acts as an intermediary that forwards the
client's requests to one or more ordinary web servers.

The client only knows the proxy, it has no idea of how many servers are
behind, where they are, or on which port. That's why we use it as the single
door of an infrastructure: one address, one place for the HTTPS, and
everything else stays hidden. Without it, each micro-service is open to the
world on its own port and has to handle the HTTPS by itself. It can also share
the requests between several copies of the same service (load balancing). The
price is one more piece to run, and if it stops, everything behind it is
unreachable.

In this workshop we will create 2 micro-services with `Node.JS` into Docker,
and put an [Nginx](https://nginx.org/) in front of them: first with one path
for each, then with one local URL for each, and to finish in HTTPS.

### Workshop

Initialize the Node.JS project creating the `package.json` and install
[Express](https://expressjs.com/):

```shell
npm init -y
npm pkg set type=module
npm i express
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` lets us
use `import`, and `npm i express` installs the web framework.

#### Define the micro-services

At the top of the project let's create a `server.js` file, we will use the
same code for both micro-services, only their name changes:

```js
// server.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080
const name = process.env.NAME || 'app'

app.get('/', (req, res) => {
    return res.status(200).json({ message: `hello from ${name}` })
})

app.listen(port, () => {
    console.log(name, 'started on port', port)
})
```

Then a `Dockerfile` to put it into a container:

```dockerfile
FROM node:26-alpine

WORKDIR /app

COPY package.json .

RUN npm i

COPY server.js .

EXPOSE 8080

CMD ["node", "server.js"]
```

And a `compose.yml` file with our 2 micro-services, `app1` and `app2`:

```yaml
services:
  app1:
    build: .
    environment:
      NAME: app1
    ports:
      - "8081:8080"

  app2:
    build: .
    environment:
      NAME: app2
    ports:
      - "8082:8080"
```

Both are listening on the `8080` port into their container, so we have to
open a different port for each on our machine. Now you can launch them !

```shell
docker compose up -d --build
```

```shell
curl http://localhost:8081
curl http://localhost:8082
```

```txt
{"message":"hello from app1"}
{"message":"hello from app2"}
```

It works, tho look at what the client has to know: one port for each
micro-service. Imagine 10 of them, all open to the world, and all of them
having to handle the HTTPS by themselves.

#### Define the Nginx configuration

Nginx reads its configuration from a file. There is a default one into the
image, so let's use a special trick from Docker to copy it into a `nginx`
folder:

```shell
mkdir nginx
docker run --rm --entrypoint cat nginx:1.31-alpine /etc/nginx/conf.d/default.conf > nginx/default.conf
```

Here is what you have into the file:

```nginx
server {
    listen       80;
    server_name  localhost;

    #access_log  /var/log/nginx/host.access.log  main;

    location / {
        root   /usr/share/nginx/html;
        index  index.html index.htm;
    }

    #error_page  404              /404.html;

    # redirect server error pages to the static page /50x.html
    #
    error_page   500 502 503 504  /50x.html;
    location = /50x.html {
        root   /usr/share/nginx/html;
    }

    # proxy the PHP scripts to Apache listening on 127.0.0.1:80
    #
    #location ~ \.php$ {
    #    proxy_pass   http://127.0.0.1;
    #}

    # pass the PHP scripts to FastCGI server listening on 127.0.0.1:9000
    #
    #location ~ \.php$ {
    #    root           html;
    #    fastcgi_pass   127.0.0.1:9000;
    #    fastcgi_index  index.php;
    #    fastcgi_param  SCRIPT_FILENAME  /scripts$fastcgi_script_name;
    #    include        fastcgi_params;
    #}

    # deny access to .htaccess files, if Apache's document root
    # concurs with nginx's one
    #
    #location ~ /\.ht {
    #    deny  all;
    #}
}
```

Way too much text, let's remove the comments and the error pages:

```nginx
server {
    listen       80;
    server_name  localhost;

    location / {
        root   /usr/share/nginx/html;
        index  index.html index.htm;
    }
}
```

Much more simple to read, so here what stays:

- `server { }`, one website that Nginx serves, we can have several of them
  into the same file.
- `listen 80`, the port where it listens.
- `server_name localhost`, the name of the website, we will come back to it
  later.
- `location / { }`, what to do for the requests starting by this path, here
  `/` so all of them. By default it sends the files of a folder, like any web
  server.

>[!NOTE]
>Every line ends with a `;` and the blocks are between `{ }`, Nginx refuses to
>start if you forget one.

#### Route by path

The interesting line was into the comments that we removed: `proxy_pass`. It
tells Nginx to not answer itself, but to send the request to another server
and give back its answer. Let's use it with one `location` for each
micro-service:

```nginx
server {
    listen       80;
    server_name  localhost;

    location /app1/ {
        proxy_pass http://app1:8080/;
    }

    location /app2/ {
        proxy_pass http://app2:8080/;
    }
}
```

So now, a request starting by `/app1/` goes to the `app1` container on its
`8080` port, same for `/app2/`. The containers of a `compose.yml` find each
other with the name of the service, that's why we can write `http://app1`.

>[!WARNING]
>The `/` at the end of `proxy_pass http://app1:8080/;` is important, it
>removes the `/app1/` part before sending the request. Without it our
>micro-service receives `/app1/`, a route that it doesn't know.

Now we can add the `nginx` service into our `compose.yml`, and remove the
`ports` of our micro-services, we don't need them anymore:

```yaml
services:
  app1:
    build: .
    environment:
      NAME: app1

  app2:
    build: .
    environment:
      NAME: app2

  nginx:
    image: nginx:1.31-alpine
    ports:
      - "80:80"
    volumes:
      - ./nginx:/etc/nginx/conf.d
```

The `volumes` line puts our `nginx` folder in place of the configuration
folder of the image, and the only port that is open on our machine is the
`80` of Nginx.

>[!WARNING]
>The `80` port must be free on your machine. If you already have a web server
>or a Kubernetes listening on it, Docker refuses to start the container, or
>you receive a `404 page not found` that doesn't come from our Nginx. Stop it
>before going further.

```shell
docker compose up -d
```

Wait a few seconds, the micro-services are recreated and need a moment to
answer:

```shell
curl http://localhost/app1/
curl http://localhost/app2/
```

```txt
{"message":"hello from app1"}
{"message":"hello from app2"}
```

Same answers as before, but both come from the same address. And if you try
the old `curl http://localhost:8081` it fails, the micro-services are not
reachable from outside anymore, Nginx is the only door:

```txt
client -> nginx:80 -> /app1/ -> app1:8080
                   -> /app2/ -> app2:8080
```

#### A local URL for each

A path is fine, tho most of the time each service has its own name, like
`api.my-website.com` and `admin.my-website.com`. Let's do the same on our
machine with `app1.localhost` and `app2.localhost`.

This is the job of `server_name`: we write one `server` block for each name,
here is the whole `nginx/default.conf`:

```nginx
server {
    listen       80;
    server_name  app1.localhost;

    location / {
        proxy_pass http://app1:8080;
    }
}

server {
    listen       80;
    server_name  app2.localhost;

    location / {
        proxy_pass http://app2:8080;
    }
}
```

Both blocks listen on the same port, so how does Nginx choose ? Each HTTP
request has a `Host` header with the name that the client asked for, and
Nginx compares it with the `server_name` of each block.

You can check the syntax of the file, and then ask Nginx to read it again
without restarting the container:

```shell
docker compose exec nginx nginx -t
docker compose exec nginx nginx -s reload
```

Let's use the real URLs:

```shell
curl http://app1.localhost
curl http://app2.localhost
```

```txt
{"message":"hello from app1"}
{"message":"hello from app2"}
```

>[!NOTE]
>In the backstage, `curl` writes the `Host: app1.localhost` header by itself
>from the URL, and Nginx chooses the micro-service with it.
>
>We didn't configure any DNS, every name that ends with `.localhost` goes to
>your own machine, it works into your browser too.
>
>For a real name it's the same idea: the DNS sends `api.my-website.com` and
>`admin.my-website.com` to the same server, and the reverse proxy on it
>chooses with the `Host` header.

#### Define the HTTPS

For the HTTPS we need a certificate and its private key. A real one is given
by an authority (like [Let's Encrypt](https://letsencrypt.org/)) that checks
that the domain is yours, for `localhost` we will sign it ourselves with
`openssl`:

```shell
mkdir certs
openssl req -x509 -newkey rsa:2048 -nodes -days 365 -keyout certs/localhost.key -out certs/localhost.crt -subj "/CN=localhost" -addext "subjectAltName=DNS:app1.localhost,DNS:app2.localhost"
```

This part seems difficult to understand, but we simply ask a certificate
(`-x509`) with a new key (`-newkey`) without password (`-nodes`), valid `365`
days, and the last option is the list of the names that it protects.

You now have two files into the `certs` folder: `localhost.crt`, the
certificate that the server shows to everybody, and `localhost.key`, the
private key.

>[!WARNING]
>The `.key` file must stay secret, the one who has it can pretend to be your
>website. **NEVER** commit it.

Now let's give them to Nginx, here is the whole `nginx/default.conf`:

```nginx
server {
    listen       80;
    server_name  app1.localhost app2.localhost;

    return 301 https://$host$request_uri;
}

server {
    listen       443 ssl;
    server_name  app1.localhost;

    ssl_certificate      /etc/nginx/certs/localhost.crt;
    ssl_certificate_key  /etc/nginx/certs/localhost.key;

    location / {
        proxy_pass http://app1:8080;
    }
}

server {
    listen       443 ssl;
    server_name  app2.localhost;

    ssl_certificate      /etc/nginx/certs/localhost.crt;
    ssl_certificate_key  /etc/nginx/certs/localhost.key;

    location / {
        proxy_pass http://app2:8080;
    }
}
```

- `listen 443 ssl`, our two blocks now listen on the port of the HTTPS.
- `ssl_certificate` and `ssl_certificate_key`, where our two files are into
  the container.
- The first block is new: everything that still arrives on the `80` port is
  sent to the same URL in `https` with a `301` redirection.

Look at the `proxy_pass` lines, they didn't change, it's still `http://`. The
HTTPS stops at Nginx and our micro-services don't know anything about it,
there is no certificate to put into each of them.

We have to open the `443` port and to give the `certs` folder to the
container, into the `compose.yml`:

```yaml
services:
  app1:
    build: .
    environment:
      NAME: app1

  app2:
    build: .
    environment:
      NAME: app2

  nginx:
    image: nginx:1.31-alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx:/etc/nginx/conf.d
      - ./certs:/etc/nginx/certs
```

```shell
docker compose up -d
```

```shell
curl https://app1.localhost
```

```txt
curl: (60) SSL certificate OpenSSL verify result: self-signed certificate (18)
More details here: https://curl.se/docs/sslcerts.html

curl failed to verify the legitimacy of the server and therefore could not
establish a secure connection to it. To learn more about this situation and
how to fix it, please visit the webpage mentioned above.
```

Don't panic, the HTTPS is working, it's `curl` that refuses our certificate
because nobody that it knows signed it. Your browser will show a warning for
the same reason.

Let's tell `curl` that we trust this certificate with the `--cacert` option:

```shell
curl --cacert certs/localhost.crt https://app1.localhost
```

```txt
{"message":"hello from app1"}
```

You can check the redirection using this command, the `-I` option only shows
the headers of the answer:

```shell
curl -I http://app2.localhost
```

```txt
HTTP/1.1 301 Moved Permanently
Server: nginx/1.31.10
Date: Mon, 14 Dec 2026 10:20:12 GMT
Content-Type: text/html
Content-Length: 170
Connection: keep-alive
Location: https://app2.localhost/
```

And if the `Location` is here, just open http://app2.localhost into your
browser, accept the warning and look at the URL !

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
