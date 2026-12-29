# Cheat sheet for Prometheus & Grafana

## Prometheus

### Preamble

Prometheus is a free software application used for event monitoring and
alerting. It records metrics in a time series database built using an HTTP pull
model, with flexible queries and real-time alerting.

The "pull model" is the thing to remember: our applications don't send anything,
they only show their numbers on a page and it's Prometheus that comes to read
it every few seconds.

Without it, to know if an application is healthy you read its logs or you
connect to the server and look: nothing tells you that the memory grows since 3
days, or that the errors doubled after the last release. A metric is a number
(requests, errors, memory...) that Prometheus stores every few seconds with its
date (what we call a time series), so we can draw it, compute on it ("requests
per second") and see what happened yesterday. The price is that it only keeps
numbers, not the detail of each event (that is the job of the logs, see the Loki
workshop), and that each different value of a label creates one more series to
store.

In this workshop we will create a micro-service with `Node.JS` into Docker
that shows its metrics with the `@prometheus-io/client` package, and launch a
Prometheus that reads them every `5` seconds.

### Workshop

Initialize the Node.JS project creating the `package.json` and install
[Express](https://expressjs.com/):

```shell
npm init -y
npm pkg set type=module
npm i express @prometheus-io/client
```

>[!WARNING]
>`npm` takes the name of your folder as the name of the project, and it fails
>with `Invalid name` if there is a special char into it (a `+` for example).
>Rename your folder if it's the case.

#### Define the micro-service

At the top of the project let's create a `server.js` file. The package comes
from the [Prometheus documentation](https://prometheus.io/docs/instrumenting/clientlibs/),
there is a list of client libraries, and the one for Node.JS is
`@prometheus-io/client`. A metric is a name with a number, so here is a
micro-service with two routes that count how many times they are called:

```js
// server.js
import express from 'express'
import client from '@prometheus-io/client'

const app = express()
const port = process.env.PORT || 8080

client.collectDefaultMetrics()

const requests = new client.Counter({
    name: 'http_requests_total',            // name of the metric
    help: 'Total of requests received',     // description of the metric
    labelNames: ['path', 'status'],         // labels to split the metric
})

app.get('/hello', (req, res) => {
    requests.inc({ path: '/hello', status: 200 })

    return res.status(200).json({ message: 'hello from the micro-service' })
})

app.get('/error', (req, res) => {
    requests.inc({ path: '/error', status: 500 })

    return res.sendStatus(500)
})

app.get('/metrics', async (req, res) => {
    res.type(client.register.contentType)

    return res.send(await client.register.metrics())
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

We've defined here:

`client.collectDefaultMetrics()` adds for free a lot of metrics about the
Node.JS process (cpu, memory...). Our own metric is a `Counter`, a number that
can only go up, and `requests.inc` is the `+1` on each call, with labels so the
same metric is split by `path` and `status`. The `/metrics` route prints
everything that the package knows, `/metrics` is the path where Prometheus
looks by default.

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

Now you can launch your micro-service, and call our routes a few times !

```shell
docker compose up -d --build
```

```shell
curl http://localhost:8080/hello
curl http://localhost:8080/hello
curl http://localhost:8080/error
```

#### Show the metrics

Let's look at what the package produces:

```shell
curl http://localhost:8080/metrics
```

You will have a pretty page with a lot of text but keep your calm, the
beginning is the default metrics (`33` of them, for the process and the
Node.JS runtime):

```txt
# HELP process_cpu_user_seconds_total Total user CPU time spent in seconds.
# TYPE process_cpu_user_seconds_total counter
process_cpu_user_seconds_total 0.03991
```

And ours is at the end:

```shell
curl -s http://localhost:8080/metrics | tail -4
```

```txt
# HELP http_requests_total Total of requests received
# TYPE http_requests_total counter
http_requests_total{path="/hello",status="200"} 2
http_requests_total{path="/error",status="500"} 1
```

It's pure text, a `HELP` line, a `TYPE` line, then one line per label
combination: the name of the metric, its labels, a space, the value. It's the
format that Prometheus reads.

#### Define the Prometheus configuration

Prometheus needs a `prometheus.yml` file to know who it has to read. There is
a default one into the image, so we can use a special trick from Docker to
copy it into our project:

```shell
docker run --rm --entrypoint cat prom/prometheus:v3.16.0 /etc/prometheus/prometheus.yml > prometheus.yml
```

Here is what you have into the file:

```yaml
# my global config
global:
  scrape_interval: 15s # Set the scrape interval to every 15 seconds. Default is every 1 minute.
  evaluation_interval: 15s # Evaluate rules every 15 seconds. The default is every 1 minute.
  # scrape_timeout is set to the global default (10s).

# Alertmanager configuration
alerting:
  alertmanagers:
    - static_configs:
        - targets:
          # - alertmanager:9093

# Load rules once and periodically evaluate them according to the global 'evaluation_interval'.
rule_files:
  # - "first_rules.yml"
  # - "second_rules.yml"

# A scrape configuration containing exactly one endpoint to scrape:
# Here it's Prometheus itself.
scrape_configs:
  # The job name is added as a label `job=<job_name>` to any timeseries scraped from this config.
  - job_name: "prometheus"

    # metrics_path defaults to '/metrics'
    # scheme defaults to 'http'.

    static_configs:
      - targets: ["localhost:9090"]
       # The label name is added as a label `label_name=<label_value>` to any timeseries scraped from this config.
        labels:
          app: "prometheus"
    scrape_native_histograms: true
```

Way too much text, let's remove the comments and the un-used parts (we will
not do any alerting here):

```yaml
global:
  scrape_interval: 15s

scrape_configs:
  - job_name: "prometheus"
    static_configs:
      - targets: ["localhost:9090"]
```

Much more simple to read, there are only two things:

- `scrape_interval`, the delay between two readings ("scraping" is the word
  for reading the metrics of someone).
- `scrape_configs`, the list of who to read. Each one is a job with a name and
  its targets, here Prometheus is reading itself on `localhost:9090`.

Let's put here `5` seconds to not wait too long, and replace the job by our
micro-service:

```yaml
global:
  scrape_interval: 5s

scrape_configs:
  - job_name: "app"
    static_configs:
      - targets: ["app:8080"]
```

>[!NOTE]
>The target is `app:8080` and not `localhost:8080`, Prometheus will be into its
>own container and the containers of a `compose.yml` find each other with the
>name of the service.

#### Launch Prometheus

Now we can add the `prometheus` service into our `compose.yml`:

```yaml
services:
  app:
    build: .
    ports:
      - "8080:8080"

  prometheus:
    image: prom/prometheus:v3.16.0
    ports:
      - "127.0.0.1:9090:9090"
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml
```

We open the `9090` port to reach its interface, only from our machine
(`127.0.0.1`) because it has no password, and the `volumes` line puts our
`prometheus.yml` in place of the default one of the image.

```shell
docker compose up -d
```

You can check if the micro-service is reachable from Prometheus point of view,
open http://localhost:9090/targets (`Status` > `Target health` into the menu),
you must see the `app` job with `1 / 1 up`.

Then go into the `Query` page, write `http_requests_total` and click on
`Execute`:

```txt
http_requests_total{instance="app:8080", job="app", path="/hello", status="200"}    2
http_requests_total{instance="app:8080", job="app", path="/error", status="500"}    1
```

Our numbers are here (`2` and `1`, like our `curl` calls), call `/hello` again,
wait `5` seconds and execute the query one more time to see it grow. The
`Graph` tab shows the history.

>[!NOTE]
>`instance` and `job` are labels that Prometheus adds by itself to know where
>the metric comes from, `path` and `status` are ours.

This is the benefit: a counter only says "how many since the start", tho what
we want to know is "how many per second right now", and Prometheus computes
it for us. Let's try those queries:

- `http_requests_total{path="/hello"}`, only the calls of `/hello`.
- `rate(http_requests_total[1m])`, the number of requests per second, computed
  on the last minute.
- `sum by (path) (rate(http_requests_total[1m]))`, the same but grouped by
  `path`.

A `rate` only moves when something happens into the last minute, and our first
calls were made before Prometheus was launched, so for now the result is empty
or `0`. Let's call each route once more, wait `5` seconds and run the queries
again:

```shell
curl http://localhost:8080/hello
curl http://localhost:8080/error
```

The values depend on your timing. Since Prometheus started, `/hello` was
called twice and `/error` once, so the rate of `/hello` is about the double:

```txt
{path="/hello"}    0.03636
{path="/error"}    0.01818
```

>[!NOTE]
>This language is named PromQL, we will not overexplain every function, you
>may check this:
>
> - https://prometheus.io/docs/prometheus/latest/querying/basics/

---
## Grafana

### Preamble

Grafana is a multi-platform open source analytics and interactive
visualization web application. It can produce charts, graphs, and alerts for
the web when connected to supported data sources.

Grafana stores nothing itself, it asks the data to someone else (here our
Prometheus) and draws it.

Why not only the Prometheus page ? It is made to try a query, tho nothing is
saved and it only knows Prometheus. In Grafana a graph is kept into a
dashboard that the whole team opens, and the same dashboard can mix several
sources (metrics from Prometheus, logs from Loki...). The price is one more
service to run and to configure.

In this workshop we will add a Grafana to our `compose.yml`, plug Prometheus
into it from a configuration file, and create a dashboard with the requests
per second of our micro-service.

### Workshop

I'm using the previous part of this workshop, so the micro-service and
Prometheus are already running. Let's add the `grafana` service into the
`compose.yml`:

```yaml
services:
  app:
    build: .
    ports:
      - "8080:8080"

  prometheus:
    image: prom/prometheus:v3.16.0
    ports:
      - "127.0.0.1:9090:9090"
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml

  grafana:
    image: grafana/grafana:13.3.1
    ports:
      - "127.0.0.1:3000:3000"
    volumes:
      - ./grafana/datasources.yml:/etc/grafana/provisioning/datasources/datasources.yml
```

The interface is on the `3000` port, and the `volumes` line gives to Grafana a
file that we are going to write now.

#### Define the data source

A data source is where Grafana finds the data. You can add it by clicking into
the interface, tho Grafana can also read it from a file at the launch, what
they call the [provisioning](https://grafana.com/docs/grafana/latest/administration/provisioning/#data-sources),
and this way we have nothing to redo if the container is removed.

Create a `grafana` folder with a `datasources.yml` file into it:

```yaml
apiVersion: 1

datasources:
  - name: Prometheus        # name shown into the interface
    type: prometheus        # which kind of data source
    url: http://prometheus:9090
```

Same as before for the url, we use the name of the service, Grafana is calling
Prometheus from its own container.

Now you can launch your Grafana !

```shell
docker compose up -d
```

Open http://localhost:3000 and log in with `admin` as user and `admin` as
password.

>[!WARNING]
>Grafana asks you to choose a new password, you can click on `Skip`,
>**ONLY IN LOCAL STATE**, never keep `admin` / `admin` on a server.

#### Draw the requests

Go into `Explore` from the menu, `Prometheus` is already selected at the top
because it's our only data source.

The query editor is on `Builder` by default, switch it to `Code` (on the right)
to write the query ourselves, and put the last one that we wrote into
Prometheus:

```txt
sum by (path) (rate(http_requests_total[1m]))
```

Click on the blue refresh button at the top right (its tooltip is `Run query`),
you will have a graph with one line per `path`. It's probably flat for now, so
let's create some traffic from a terminal:

```shell
while true; do curl -s http://localhost:8080/hello > /dev/null; sleep 0.5; done
```

Run the query again from time to time and the `/hello` line goes up until
`2`, our loop does `2` requests per second and the `rate` is computed on the
last minute.

#### Create the dashboard

Explore is made to search, nothing is saved. To keep our graph, first open the
`Options` under the query and put the `Type` on `Range` (with `Both` each line
is twice into the dashboard). Then click on `Add` > `Add to dashboard` at the
top, keep `New dashboard` into the window that opens, then `Open dashboard`.

We now have a dashboard with our graph into a panel, click on `Save` at the
top right, choose a title and `Save` again.

And if the line is here, stop your loop, call `/error` a few times, click on
`Refresh` and just watch it !

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
