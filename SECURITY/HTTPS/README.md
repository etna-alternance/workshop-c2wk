# Cheat sheet for HTTPS

## HTTPS

### Preamble

HTTPS (Hypertext Transfer Protocol Secure) is an extension of HTTP where the
communication is encrypted with TLS, and where the server proves who it is
with a certificate signed by an authority that the browser trusts.

Why does it exist ? Plain HTTP travels as readable text: the Wi-Fi of a
cafe, a router or a provider on the way can read the page, the passwords sent
to it, and even change them. And nothing proves that the server is the real
one. TLS encrypts the exchange and the certificate gives the identity, the
price is a certificate to create and to renew, and a bit of CPU.

So, is it possible to serve a page only in HTTPS and refuse the HTTP ? Yes, and
we will see three ways to do it, what the client sees for each, and why we
pick one.

In this workshop we will serve a static web page with
[Nginx](https://nginx.org/) into Docker, create our own small certificate
authority with `openssl` to sign the certificate of `localhost`, see the
warning of the browser, and make it disappear. We will not come back into the
Nginx basics, they are into the reverse proxy workshop, where we already made a
simple self-signed certificate.

### Workshop

Let's create a folder for the web page, one for the Nginx configuration, and a
`html/index.html` page inside:

```shell
mkdir html nginx
```

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>My secure page</title>
</head>
<body>
    <h1>Hello from nginx</h1>
    <p>If you read this, the page is served.</p>
</body>
</html>
```

#### Serve it in HTTP

We use the official [Nginx image](https://hub.docker.com/_/nginx), so let's
create `nginx/default.conf`:

```nginx
# nginx/default.conf
server {
    listen       80;
    server_name  localhost;

    location / {
        root   /usr/share/nginx/html;
        index  index.html;
    }
}
```

And a `compose.yml` that puts our page and our configuration into the
container, with `:ro` because Nginx only needs to read them:

```yaml
# compose.yml
services:
  nginx:
    image: nginx:1.31-alpine
    ports:
      - "80:80"
    volumes:
      - ./html:/usr/share/nginx/html:ro
      - ./nginx:/etc/nginx/conf.d:ro
```

>[!WARNING]
>The `80` and `443` ports must be free on your machine. If you have a web
>server or a Kubernetes listening on them, Docker refuses to start, or worse
>you receive an answer that doesn't come from our Nginx (a local k3s with
>Traefik answers on IPv4 only, so `curl` works and the browser doesn't). Stop
>it before going further, or use `8443:443` and add `:8443` to every URL of
>this workshop.

```shell
docker compose up -d
```

```shell
curl -s -i http://localhost
```

```txt
HTTP/1.1 200 OK
Server: nginx/1.31.10
Content-Type: text/html
Content-Length: 211
Connection: keep-alive
...

<!DOCTYPE html>
...
```

It works. Now let's see what anybody between the browser and the server sees.
We listen to the network of the container with `tcpdump` (installed on the fly
into the Alpine container) while we send a request, and we keep only the lines
with the request and the title of the page:

```shell
docker compose exec -T nginx apk add -q tcpdump
```

```shell
docker compose exec -T nginx sh -c "timeout 6 tcpdump -l -A -n -i eth0 port 80 2>/dev/null | grep -a -E 'GET|<h1>'" &
sleep 2; curl -s http://localhost > /dev/null; wait
```

```txt
22:30:09.628779 IP 172.21.0.1.57204 > 172.21.0.2.80: Flags [P.], seq 1:74, ack 1, win 63, options [nop,nop,TS val 1603220638 ecr 1738920908], length 73: HTTP: GET / HTTP/1.1
_.4.g...GET / HTTP/1.1
    <h1>Hello from nginx</h1>
```

The request and the content of the page are readable by anybody who listens.
That's what HTTPS fixes.

#### Create our certificate authority

A certificate is a name (here `localhost`) signed by someone. The browser
doesn't know our certificate, but it knows a list of authorities and trusts
what they sign. We can't ask a real one for `localhost`, so we will be our own
authority: a key and a certificate for the authority (the CA), then a key and a
certificate for our server, signed by the CA. Trust the CA once in the
browser, and everything it signs is trusted.

Let's start with the CA:

```shell
mkdir certs
openssl req -x509 -newkey rsa:4096 -nodes -days 3650 -keyout certs/ca.key -out certs/ca.crt -subj "/CN=ETNA Workshop CA"
```

Lots of dots and `+` are printed, it's only the key being generated. We have
asked a certificate (`-x509`) with a new key (`-newkey`) without password
(`-nodes`), valid `3650` days, with a name that we choose (`-subj`).

>[!WARNING]
>`ca.key` is the key of our authority: the one who has it can sign a
>certificate for **ANY** website, and your browser will trust it.
>**NEVER** share it, **NEVER** commit it, **ONLY IN LOCAL STATE**.

Now the key of our server and a request to be signed (a `csr`), with the names
that the certificate protects:

```shell
openssl req -new -newkey rsa:2048 -nodes -keyout certs/localhost.key -out certs/localhost.csr -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
```

The `subjectAltName` (the SAN) is the important part: browsers only read the
names from there, the `CN` alone is ignored. Without the SAN they refuse the
certificate even if the CA is trusted.

And we sign the request with our CA:

```shell
openssl x509 -req -in certs/localhost.csr -CA certs/ca.crt -CAkey certs/ca.key -CAcreateserial -days 365 -copy_extensions copy -out certs/localhost.crt
```

```txt
Certificate request self-signature ok
subject=CN=localhost
```

We took the request, the CA (`-CA` and `-CAkey`), `-CAcreateserial` writes a
`ca.srl` file with the serial number of the certificates it signs, and
`-copy_extensions copy` keeps the SAN of the request. We ask only `365` days
for the server: the shorter it lives, the less a stolen key is useful. For the
public websites the browsers even refuse more than `200` days.

You now have into `certs`: `ca.crt`, `ca.key`, `localhost.crt`, `localhost.key`
(plus the `csr` and the `srl` that we don't need anymore). If you use `git`,
add `certs/` into the `.gitignore` of the project.

#### Serve it in HTTPS

Let's listen on both ports with the same website, and give the certificate and
its key to Nginx:

```nginx
# nginx/default.conf
server {
    listen       80;
    listen       443 ssl;
    server_name  localhost;

    ssl_certificate      /etc/nginx/certs/localhost.crt;
    ssl_certificate_key  /etc/nginx/certs/localhost.key;

    location / {
        root   /usr/share/nginx/html;
        index  index.html;
    }
}
```

`listen 443 ssl` is the port of the HTTPS, and the two `ssl_certificate*` lines
are where our files are into the container. Same for the `compose.yml`, with
the `443` port and the `certs` folder:

```yaml
# compose.yml
services:
  nginx:
    image: nginx:1.31-alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./html:/usr/share/nginx/html:ro
      - ./nginx:/etc/nginx/conf.d:ro
      - ./certs:/etc/nginx/certs:ro
```

```shell
docker compose up -d
```

```shell
curl https://localhost
```

```txt
curl: (60) SSL certificate OpenSSL verify result: unable to get local issuer certificate (20)
More details here: https://curl.se/docs/sslcerts.html

curl failed to verify the legitimacy of the server and therefore could not
establish a secure connection to it. To learn more about this situation and
how to fix it, please visit the webpage mentioned above.
```

Don't panic, the HTTPS works, it's `curl` that doesn't know who signed the
certificate: "unable to get local issuer certificate", the issuer is our CA.
Open https://localhost into Firefox and you have the same, a red page. This is
what it says (Firefox 159):

```txt
Be careful. Something doesn't look right.

Firefox spotted a potentially serious security issue with localhost. Someone
pretending to be the site could try to steal things like credit card info,
passwords, or emails.

Error Code: SEC_ERROR_UNKNOWN_ISSUER
```

The error code (under the `Advanced` button) says the same thing as `curl`: the
issuer is unknown. Let's tell `curl` that we trust our CA with `--cacert`:

```shell
curl -s --cacert certs/ca.crt https://localhost
```

```txt
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>My secure page</title>
...
```

For Firefox, we give it `ca.crt` (**NEVER** the `.key`). In its settings, go to
`Privacy & Security`, into the `Certificates` part click `Manage certificates`,
then the `Authorities` tab and `Import…`, choose `certs/ca.crt` and tick the
box that says it can identify websites. Reload https://localhost: the page
is here, with a clean padlock and no warning. The other browsers have the same
kind of page, search `certificates` into their settings.

Let's replay the `tcpdump` of before, on the `443` port this time (the
container was recreated, so we install `tcpdump` again).
We keep the lines that carry data (`Flags [P.]`), so we can see that something
travels:

```shell
docker compose exec -T nginx apk add -q tcpdump
```

```shell
docker compose exec -T nginx sh -c "timeout 6 tcpdump -l -n -i eth0 port 443 2>/dev/null | grep -a 'Flags \[P\.\]'" &
sleep 2; curl -s --cacert certs/ca.crt https://localhost > /dev/null; wait
```

```txt
22:48:59.972978 IP 172.19.0.1.45888 > 172.19.0.2.443: Flags [P.], seq 1:1570, ack 1, win 63, options [nop,nop,TS val 1589703410 ecr 4160412774], length 1569
22:48:59.975335 IP 172.19.0.2.443 > 172.19.0.1.45888: Flags [P.], seq 1:2463, ack 1570, win 66, options [nop,nop,TS val 4160412777 ecr 1589703410], length 2462
22:48:59.976051 IP 172.19.0.1.45888 > 172.19.0.2.443: Flags [P.], seq 1570:1751, ack 2463, win 68, options [nop,nop,TS val 1589703413 ecr 4160412777], length 181
22:48:59.976185 IP 172.19.0.2.443 > 172.19.0.1.45888: Flags [P.], seq 2463:2750, ack 1751, win 69, options [nop,nop,TS val 4160412778 ecr 1589703413], length 287
22:48:59.976234 IP 172.19.0.2.443 > 172.19.0.1.45888: Flags [P.], seq 2750:3053, ack 1751, win 69, options [nop,nop,TS val 4160412778 ecr 1589703413], length 303
22:48:59.979062 IP 172.19.0.2.443 > 172.19.0.1.45888: Flags [P.], seq 3053:3379, ack 1751, win 69, options [nop,nop,TS val 4160412781 ecr 1589703413], length 326
22:48:59.979439 IP 172.19.0.1.45888 > 172.19.0.2.443: Flags [P.], seq 1751:1775, ack 3379, win 76, options [nop,nop,TS val 1589703416 ecr 4160412781], length 24
```

Packets are there, but the request (`GET / HTTP/1.1`) and the page (`<h1>`)
are encrypted into them, with the `-A` option and our first `grep` we get
nothing to read. That's the benefit of the HTTPS.

You can also check the certificate from the server side with `openssl`,
`s_client` plays the browser and the `CAfile` option is our trust list:

```shell
openssl s_client -connect localhost:443 -servername localhost -CAfile certs/ca.crt </dev/null 2>/dev/null | openssl x509 -noout -subject -issuer -dates
```

```txt
subject=CN=localhost
issuer=CN=ETNA Workshop CA
notBefore=Dec  9 15:56:58 2026 GMT
notAfter=Dec  9 15:56:58 2027 GMT
```

The `notAfter` line is the expiry date: our server certificate dies in one
year, then we redo the last `openssl x509 -req` command with the same CSR. And
without the `-CAfile` option, `s_client` doesn't trust it, like `curl` before:

```shell
openssl s_client -connect localhost:443 -servername localhost </dev/null 2>/dev/null | grep "Verify return code"
```

```txt
Verify return code: 21 (unable to verify the first certificate)
```

#### Refuse the HTTP

The HTTPS works, tho `http://localhost` still answers the page, because of the
`listen 80`. Is it possible to refuse it ? Yes, and there are three ways.

The first one: Nginx still listens on the `80`, but it closes the connection
without any answer, with the special code `444` of Nginx. Let's put it into
its own `server` block:

```nginx
# nginx/default.conf
server {
    listen       80;
    server_name  localhost;

    return 444;
}

server {
    listen       443 ssl;
    server_name  localhost;

    ssl_certificate      /etc/nginx/certs/localhost.crt;
    ssl_certificate_key  /etc/nginx/certs/localhost.key;

    location / {
        root   /usr/share/nginx/html;
        index  index.html;
    }
}
```

Nginx can read it again without restarting the container:

```shell
docker compose exec nginx nginx -t
docker compose exec nginx nginx -s reload
```

```shell
curl http://localhost
```

```txt
curl: (52) Empty reply from server
```

The connection is accepted, then closed with no word. The refusal is
clear, tho the port stays open and Nginx still spends a little time on each
connection.

The second one is the usual one on the internet: a redirection. Replace
`return 444;` by:

```nginx
    return 301 https://$host$request_uri;
```

```shell
docker compose exec nginx nginx -s reload
```

Nginx needs a second to take it, then:

```shell
curl -I http://localhost
```

```txt
HTTP/1.1 301 Moved Permanently
Server: nginx/1.31.10
Content-Type: text/html
Location: https://localhost/
```

Here the browser doesn't see any refusal, it goes to the HTTPS by itself.
That's why websites do it: a visitor who types the name without `https://`
still arrives.

>[!WARNING]
>The first request is still in clear text before the redirection. The header
>`Strict-Transport-Security` (HSTS) tells the browser to never try the HTTP
>again, but it sticks into the browser for a long time, don't try it on
>`localhost`.

The third one: no `listen 80` at all, and no `80` port opened by Docker. Nobody
is listening, so the system itself refuses. This is the one that we keep: it's
the only one that really refuses, there is nothing to configure on the `80`,
nothing that can be badly configured, and it's the shortest. Here is the final
`nginx/default.conf`:

```nginx
# nginx/default.conf
server {
    listen       443 ssl;
    server_name  localhost;

    ssl_certificate      /etc/nginx/certs/localhost.crt;
    ssl_certificate_key  /etc/nginx/certs/localhost.key;

    location / {
        root   /usr/share/nginx/html;
        index  index.html;
    }
}
```

And the final `compose.yml`, without the `80` line:

```yaml
# compose.yml
services:
  nginx:
    image: nginx:1.31-alpine
    ports:
      - "443:443"
    volumes:
      - ./html:/usr/share/nginx/html:ro
      - ./nginx:/etc/nginx/conf.d:ro
      - ./certs:/etc/nginx/certs:ro
```

>[!NOTE]
>If your Nginx has to keep the `80` port for a reason, take the redirection of
>the second way. The first one is for the connections that you want to drop
>without any explanation.

>[!NOTE]
>If you send an HTTP request to the HTTPS port (`curl http://localhost:443`),
>Nginx answers `400 The plain HTTP request was sent to HTTPS port`. It's not
>our page, nothing is leaked, tho it's an answer and not a refusal: the
>refusal of the `80` is about the port, not about the protocol.

Let's apply it, Docker recreates the container because the `ports` changed:

```shell
docker compose up -d
```

And if the HTTP is refused, just launch it !

```shell
curl http://localhost
```

```txt
curl: (7) Failed to connect to localhost port 80 after 0 ms: Could not connect to server
```

With `curl -v` the line before says the real word: `connect to 127.0.0.1 port
80 failed: Connection refused`. And the HTTPS still answers:

```shell
curl -s --cacert certs/ca.crt https://localhost
```

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>My secure page</title>
</head>
<body>
    <h1>Hello from nginx</h1>
    <p>If you read this, the page is served.</p>
</body>
</html>
```

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
