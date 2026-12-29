# Cheat sheet for Loki

## Loki

### Preamble

Loki is an open source tool made by Grafana Labs that collects the logs (the
lines that an application writes when something happens) of many applications
into one place.

Each application writes its logs into its own corner, Loki is the single place
where all of them are sent, and we find them back with labels (which service,
which level...) instead of opening each container.

Without it, the logs stay where they are written: to find an error you ask
each container one by one, and when a container is removed its logs are gone
with it. With 10 micro-services on 3 servers, that is not possible. Loki is the
single place where everything is sent and kept, and because it only indexes
the labels, not the whole text of each line, it stays light and cheap to run.
The price is that a search into the content of the lines reads the logs of the
selected streams (so we always start by the labels), and that it is not made
for numbers, that is the job of Prometheus. For one container, `docker logs` is
enough.

In this workshop we will create a micro-service with `Node.JS` into Docker that
writes logs, launch a Loki, let
[Alloy](https://grafana.com/docs/alloy/latest/) collect the logs of all our
containers and push them into it, and read them into Grafana.

### Workshop

Initialize the Node.JS project creating the `package.json` and install
[Express](https://expressjs.com/):

```shell
npm init -y
npm pkg set type=module
npm i express
```

`npm pkg set type=module` lets us use `import` into our files.

#### Define the micro-service

At the top of the project let's create a `server.js` file, with two routes
that write a log when they are called:

```js
// server.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080

app.get('/hello', (req, res) => {
    console.log('info: someone said hello')

    return res.status(200).json({ message: 'hello from the micro-service' })
})

app.get('/error', (req, res) => {
    console.error('error: something is broken')

    return res.sendStatus(500)
})

app.listen(port, () => {
    console.log('server started on port', port)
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

And a `compose.yml` file, we will add the other services into it later:

```yaml
services:
  app:
    build: .
    ports:
      - "8080:8080"
```

Now you can launch your micro-service and call both routes !

```shell
docker compose up -d --build
```

```shell
curl http://localhost:8080/hello
curl http://localhost:8080/error
```

Our logs are written, the only way to read them for now is to ask Docker:

```shell
docker compose logs app
```

```txt
app-1  | server started on port 8080
app-1  | info: someone said hello
app-1  | error: something is broken
```

It's fine with one container, tho imagine 10 micro-services on 3 servers, you
will not connect yourself everywhere to search an error. And if the container
is removed, its logs are gone with it.

#### Launch Loki

Let's add the `loki` service into our `compose.yml`:

```yaml
services:
  app:
    build: .
    ports:
      - "8080:8080"

  loki:
    image: grafana/loki:3.7.10
    ports:
      - "127.0.0.1:3100:3100"
```

The `3100` port is its HTTP API, Loki has no interface, everything is done
with requests. It has no password either, so with `127.0.0.1` only our machine
can open it, not the whole network.

```shell
docker compose up -d
```

You can check if Loki is ready using this command:

```shell
curl http://localhost:3100/ready
```

```txt
Ingester not ready: waiting for 15s after being ready
```

Don't panic, it's written into the message, Loki needs around `15` seconds
after its launch. Try again until you have `ready`.

#### Collect the logs of the containers

Our micro-service already writes its logs and Docker already keeps them, so we
only need someone that reads them from Docker and pushes them to Loki. This is
the job of Alloy, so we don't have to modify each application to make it talk
to Loki. Let's scrap the doc, there is a component made to read the logs of
Docker:
- https://grafana.com/docs/alloy/latest/reference/components/loki/loki.source.docker/

At the end of the page you can see an example, we will bend it to our need:

```alloy
discovery.docker "linux" {
  host = "unix:///var/run/docker.sock"
}

loki.source.docker "default" {
  host       = "unix:///var/run/docker.sock"
  targets    = discovery.docker.linux.targets
  labels     = {"app" = "docker"}
  forward_to = [loki.write.local.receiver]
}

loki.write "local" {
  endpoint {
    url = "http://loki:3100/loki/api/v1/push"
  }
}
```

>[!NOTE]
>This file is not YAML or JSON, Alloy has its own syntax, but don't panic, it's
>very easy.
>
>Here is a quick showdown of what you have to remember:
>
> - A block is `kind "name" { ... }`, the kind says what it does and the name
>   is yours.
> - A block can use what another one gives: `discovery.docker.linux.targets`
>   is the `targets` of the block `discovery.docker "linux"`.

It's a pipeline, each block gives its result to the next one:

- `discovery.docker`, asks Docker the list of the running containers.
- `loki.source.docker`, reads the logs of those containers.
- `loki.write`, pushes them to Loki, on its HTTP API.

With this example, all the logs get the same label `app="docker"`, and we
could not ask only for our micro-service. Docker knows the name of the service
of each container, so let's use it as a label instead, with one more block
between the discovery and the reading. Here is our `config.alloy`:

```alloy
discovery.docker "linux" {
  host = "unix:///var/run/docker.sock"
}

discovery.relabel "service" {
  targets = discovery.docker.linux.targets

  rule {
    source_labels = ["__meta_docker_container_label_com_docker_compose_service"]
    target_label  = "service"
  }
}

loki.source.docker "default" {
  host       = "unix:///var/run/docker.sock"
  targets    = discovery.relabel.service.output
  forward_to = [loki.write.local.receiver]
}

loki.write "local" {
  endpoint {
    url = "http://loki:3100/loki/api/v1/push"
  }
}
```

The `discovery.relabel` block takes the containers found by the discovery, and
its `rule` copies an information that Docker gives about each of them (the
really long name is the name of the service into the `compose.yml`) into a
label named `service`. Then `loki.source.docker` reads the containers from this
new block, and we removed the `app="docker"` label.

Now we can add the `alloy` service into our `compose.yml`:

```yaml
services:
  app:
    build: .
    ports:
      - "8080:8080"

  loki:
    image: grafana/loki:3.7.10
    ports:
      - "127.0.0.1:3100:3100"

  alloy:
    image: grafana/alloy:v1.22.0
    volumes:
      - ./config.alloy:/etc/alloy/config.alloy
      - /var/run/docker.sock:/var/run/docker.sock
```

The first volume puts our `config.alloy` in place of the default one of the
image, the second one is the socket of Docker, it's what allows Alloy to ask
the list of the containers and their logs.

>[!WARNING]
>Giving the socket of Docker to a container is giving it the control of all
>your containers, **ONLY IN LOCAL STATE** like this, never without knowing
>what the image does.

```shell
docker compose up -d
```

Call `/hello` and `/error` again, and let's see what Loki knows about the
`service` label, using its HTTP API:

```shell
curl http://localhost:3100/loki/api/v1/label/service/values
```

```txt
{"status":"success","data":["alloy","app","loki"]}
```

One value for each service of our `compose.yml` (and one more for each other
container of your machine, Alloy takes them all). And this is the benefit, we
ask for the errors of our micro-service only, whatever the container, with a
query that starts with the labels and then filters on the content of the line:

```shell
curl -G http://localhost:3100/loki/api/v1/query_range --data-urlencode 'query={service="app"} |= "error"'
```

```txt
{"status":"success","data":{"resultType":"streams","result":[{"stream":{"detected_level":"error","service":"app","service_name":"app"},"values":[["1797244444580320782","error: something is broken"],["1797244443569905831","error: something is broken"]]}],"stats":{...
```

Our lines are here with their labels and their date in nanoseconds, tho the
other logs are not. A log for Loki is only that: some labels to find it back,
a date and the line itself. And there are two of them, because Alloy reads the
logs the container already had when it started, so the first `/error` call is
found too.

#### Read the logs with Grafana

Reading JSON into a terminal is not really friendly, so let's add a
[Grafana](https://grafana.com/docs/grafana/latest/) to have an interface, it's
the last service of our `compose.yml`:

```yaml
services:
  app:
    build: .
    ports:
      - "8080:8080"

  loki:
    image: grafana/loki:3.7.10
    ports:
      - "127.0.0.1:3100:3100"

  alloy:
    image: grafana/alloy:v1.22.0
    volumes:
      - ./config.alloy:/etc/alloy/config.alloy
      - /var/run/docker.sock:/var/run/docker.sock

  grafana:
    image: grafana/grafana:13.3.1
    ports:
      - "127.0.0.1:3000:3000"
    volumes:
      - ./grafana/datasources.yml:/etc/grafana/provisioning/datasources/datasources.yml
```

Grafana stores nothing itself, it asks the data to a data source, here our
Loki. We can give it from a file that Grafana reads at the launch, so create a
`grafana` folder with a `datasources.yml` file into it:

```yaml
apiVersion: 1

datasources:
  - name: Loki              # name shown into the interface
    type: loki              # which kind of data source
    url: http://loki:3100
```

The url uses the name of the service, the containers of a `compose.yml` find
each other with it.

```shell
docker compose up -d
```

Open http://localhost:3000 and log in with `admin` as user and `admin` as
password, Grafana asks you to choose a new one, you can click on `Skip`.

Go into `Explore` from the menu, `Loki` is already selected at the top because
it's our only data source. The query editor is on `Builder` by default, switch
it to `Code` (on the right) and write the same kind of query that we sent with
`curl`:

```txt
{service="app"}
```

Click on the blue refresh button at the top right (its tooltip is `Run query`),
and all the logs of our micro-service are here, with their date and their level.

Same as before we can filter on the content of the line, `|=` means
"contains":

```txt
{service="app"} |= "error"
```

>[!NOTE]
>This language is named LogQL, we will not overexplain every operator, you may
>check this:
>
> - https://grafana.com/docs/loki/latest/query/

And if your errors are here, click on the `Live` button at the top right, call
`/error` from your terminal and just watch them arrive !

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
