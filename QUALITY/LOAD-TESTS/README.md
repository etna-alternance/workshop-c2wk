# Cheat sheet for Load testing

## k6

### Preamble

Load testing is the process of putting demand on a system and measuring its
response, to know how it behaves under a normal load and under a peak.

[k6](https://k6.io) (or Grafana k6) is an open source load testing tool: you
write your test in JavaScript, k6 plays it with as many virtual users as you
want at the same time, and at the end it gives you a summary of what happened.

In this workshop we will create a small telemetry API with `Node.JS` that
answers random numbers, hit it with `10` then `300` virtual users from the
official Docker image of k6, learn how to read the p50, p95 and p99 of the
summary, and make the test fail when our API is too slow.

### Workshop

Initialize the Node.JS project creating the `package.json` and install
[Express](https://expressjs.com/):

```shell
npm init -y
npm pkg set type=module
npm i express
```

#### Define the telemetry API

At the top of the project let's create a `server.js` file, with only one route
that gives the last measures of a sensor (random numbers can do the job):

```js
// server.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080

// wait without blocking the server, like a call to a database
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// keep the server busy, like a real computation
const compute = (ms) => {
    const end = Date.now() + ms
    while (Date.now() < end) {}
}

app.get('/telemetry', async (req, res) => {
    compute(5)

    // 3 requests out of 100 are slow, the others are fast
    if (Math.random() < 0.03) {
        await sleep(500 + Math.random() * 500)
    } else {
        await sleep(10 + Math.random() * 20)
    }

    // 1 request out of 200 fails
    if (Math.random() < 0.005) {
        return res.sendStatus(500)
    }

    return res.status(200).json({
        temperature: Math.round(Math.random() * 40),
        humidity: Math.round(Math.random() * 100),
        battery: Math.round(Math.random() * 100),
    })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

The interesting part is not the numbers but the time it takes to answer, a
real API doesn't always answer in the same time, so we simulate one:

- `compute(5)` keeps the server busy `5`ms on each request, like a real
  computation. Node.JS does only one thing at a time, so during those `5`ms
  the other requests wait their turn, keep this in mind for later.
- Then we wait like if we were calling a database: `10` to `30`ms most of the
  time, but `3` requests out of `100` take between `500`ms and `1`s.
- And `1` request out of `200` fails with a `500`.

Now you can launch your API !

```shell
node server.js
```

Into another terminal:

```shell
curl http://localhost:8080/telemetry
```

```txt
{"temperature":6,"humidity":86,"battery":60}
```

#### Measure by hand

Before any tool, let's measure the time of our API ourselves. `curl` can print
it with the `-w` option, so let's call it `20` times:

```shell
for i in $(seq 20); do curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' http://localhost:8080/telemetry; done
```

```txt
200 0.019279s
200 0.021968s
200 0.025360s
200 0.018811s
200 0.034088s
200 0.018463s
200 0.020018s
200 0.026875s
200 0.595860s
200 0.026732s
200 0.024949s
200 0.021240s
200 0.028415s
200 0.023682s
200 0.017280s
200 0.025908s
200 0.016972s
200 0.017845s
200 0.017835s
200 0.020856s
```

Most of the answers are around `20`ms, and maybe you saw a slow one like me
(`0.59`s), maybe not: it's `3` out of `100`, so with `20` calls it's a matter
of luck. And we were only one user, calling one time after the other.

So to know how our API really behaves we need thousands of requests, from a lot
of users at the same time, and someone to compute the numbers for us. That's
the job of k6.

#### Generate the test script

Let's look into the [k6 documentation](https://grafana.com/docs/k6/latest/get-started/running-k6/),
there is a `docker` tab for each command, so nothing to install:

>```shell
>docker run --rm -u $(id -u) -v $PWD:/app -w /app grafana/k6 new
>```
>
>```shell
>docker run --rm -i grafana/k6 run - <script.js
>```
>
>https://grafana.com/docs/k6/latest/get-started/running-k6/

The first one shares our folder with the container, so k6 can write the new
script into it, the second one sends the script through `-` (the standard
input). It works, tho we don't want to remember two different commands, so
let's take the first one for everything and create an alias to use k6 as if it
was installed on our machine:

```shell
alias k6='docker run --rm -it --network host -u "$(id -u)" -v "$PWD":/app -w /app grafana/k6:2.4.0'
```

We will not overexplain every Docker option, but those ones matter here:

- `-v "$PWD":/app -w /app`, our current folder is shared with the container
  and k6 works into it.
- `-u "$(id -u)"`, k6 runs with our user, otherwise it has no right to write
  into our folder and you have `ERRO[0000] open script.js: permission denied`.
- `--network host`, the container uses the network of our machine, so
  `localhost:8080` from k6 point of view is our API.
- `--rm -it`, the container is removed at the end, and k6 gets our terminal to
  draw its progress bar.

>[!NOTE]
>The alias only lives into your current terminal, and only works from the
>folder of the project. Create it again if you open another terminal.

>[!WARNING]
>`--network host` works as it is on Linux. With Docker Desktop (Mac or
>Windows) you have to enable it into `Settings` > `Resources` > `Network` >
>`Enable host networking` (version `4.34` and later), otherwise remove the
>option and replace `localhost` by `host.docker.internal` into the script.

Now let's create our script:

```shell
k6 new
```

```txt
New script created: script.js (minimal template).
```

Here is what you have into `script.js`:

```js
import http from 'k6/http';
import { sleep, check } from 'k6';

export const options = {
  vus: 10,
  duration: '30s',
};

export default function() {
  let res = http.get('https://quickpizza.grafana.com');
  check(res, { "status is 200": (res) => res.status === 200 });
  sleep(1);
}
```

No big file this time, it's pretty straight forward, so here the lines:

- It looks like Node.JS but it's not, k6 runs the JavaScript by itself, so the
  modules come from k6 (`k6/http`, `k6`) and not from `npm`.
- `options` is the configuration of the test, here `10` virtual users (VUs)
  during `30` seconds.
- `export default function()` is what each virtual user does in a loop, one
  loop is what k6 calls an iteration: a `GET` request, a `check` of the answer,
  and a `sleep(1)` because a real user doesn't click all the time.
- `check` is like an assertion of a unit test, tho it doesn't stop anything,
  it only counts the success and the failures.

The default target is a demo website of Grafana, let's put here our API:

```js
import http from 'k6/http';
import { sleep, check } from 'k6';

export const options = {
  vus: 10,
  duration: '30s',
};

export default function() {
  let res = http.get('http://localhost:8080/telemetry');
  check(res, { "status is 200": (res) => res.status === 200 });
  sleep(1);
}
```

#### Launch the test

Our API is still running into the other terminal, so just launch it !

```shell
k6 run script.js
```

You will have a progress bar during `30` seconds, then a pretty wall of numbers
but keep your calm and let's decrypt it:

```txt
         /\      Grafana   /‾‾/
    /\  /  \     |\  __   /  /
   /  \/    \    | |/ /  /   ‾‾\
  /          \   |   (  |  (‾)  |
 / __________ \  |_|\_\  \_____/


     execution: local
        script: script.js
        output: -

     scenarios: (100.00%) 1 scenario, 10 max VUs, 1m0s max duration (incl. graceful stop):
              * default: 10 looping VUs for 30s (gracefulStop: 30s)



  █ TOTAL RESULTS

    checks_total.......: 292    9.235727/s
    checks_succeeded...: 99.65% 291 out of 292
    checks_failed......: 0.34%  1 out of 292

    ✗ status is 200
      ↳  99% — ✓ 291 / ✗ 1

    HTTP
    http_req_duration..............: avg=49.46ms min=15.16ms med=27.2ms  max=944.21ms p(90)=34.84ms p(95)=54.94ms
      { expected_response:true }...: avg=49.53ms min=15.16ms med=27.17ms max=944.21ms p(90)=34.85ms p(95)=55.22ms
    http_req_failed................: 0.34% 1 out of 292
    http_reqs......................: 292   9.235727/s

    EXECUTION
    iteration_duration.............: avg=1.05s   min=1.01s   med=1.02s   max=1.94s    p(90)=1.03s   p(95)=1.05s
    iterations.....................: 292   9.235727/s
    vus............................: 1     min=1        max=10
    vus_max........................: 10    min=10       max=10

    NETWORK
    data_received..................: 82 kB 2.6 kB/s
    data_sent......................: 23 kB 730 B/s




default ✓ [======================================] 10 VUs  30s
```

Your numbers will be a bit different, our API is random, but the shape will be
the same. The top part is what k6 was asked to do: `10 looping VUs for 30s`.
Then the `TOTAL RESULTS` are grouped by family (`HTTP`, `EXECUTION`,
`NETWORK`), and the first lines are our `check`: `1` request out of `292` was
not a `200`, it's our `1` out of `200` that fails.

Also, look at the last line, the test is `✓` even if a check failed. A check
only counts, it never fails a test, we will come back into this later.

#### Read the percentiles

Let's focus into the line that matters the most, the time of our requests:

```txt
http_req_duration..............: avg=49.46ms min=15.16ms med=27.2ms  max=944.21ms p(90)=34.84ms p(95)=54.94ms
```

- `avg`, the average: all the times added and divided by the number of
  requests.
- `min` and `max`, the fastest and the slowest request.
- `med`, the median, also called p50: half of the requests were faster than
  this value, and half were slower.
- `p(90)` and `p(95)`, the 90th and 95th percentiles: `90`% (or `95`%) of the
  requests were faster than this value.

>[!NOTE]
>To get a percentile, take all the durations, sort them from the fastest to
>the slowest, and take the one at `95`% of the list, that's the p95. The p50
>is the one in the middle, so it's the median.

So the p95 reads "`95` users out of `100` waited less than `54.94`ms", and the
`5` others waited more.

Now look at `avg` and `med`, the average is almost twice the median. Who waited
`49`ms ? Basically nobody: most of the users waited around `27`ms, and a few
waited almost one second. Those few slow requests pull the average up, it's
why we say that the average lies, and why we read percentiles instead.

Tho the slow requests are `3` out of `100`, they are after the p95, so we
don't see them here and k6 doesn't show more by default. Let's look into the
[options of k6](https://grafana.com/docs/k6/latest/using-k6/k6-options/reference/#summary-trend-stats):

>Define which stats for Trend metrics (e.g. response times, group/iteration
>durations, etc.) will be shown in the end-of-test summary.
>```js
>export const options = {
>  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99.99)', 'count'],
>};
>```
>
>https://grafana.com/docs/k6/latest/using-k6/k6-options/reference/#summary-trend-stats

Let's keep the default ones and add the p99 into our `options`:

```js
import http from 'k6/http';
import { sleep, check } from 'k6';

export const options = {
  vus: 10,
  duration: '30s',
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

export default function() {
  let res = http.get('http://localhost:8080/telemetry');
  check(res, { "status is 200": (res) => res.status === 200 });
  sleep(1);
}
```

```shell
k6 run script.js
```

```txt
http_req_duration..............: avg=50.45ms min=14.78ms med=26.54ms max=919.51ms p(90)=35.98ms p(95)=44.59ms p(99)=758.79ms
```

Here they are: `27`ms for the p50, `45`ms for the p95, and `759`ms for the
p99. `1` user out of `100` waits that long, it's what we call the tail latency.
And this time the average (`50`ms) is even above the p95: it's more than what
`95` users out of `100` waited, so it describes nobody.

`1` out of `100` seems nothing, tho keep in mind that one page often calls an
API many times: with `20` calls per page, almost `1` user out of `5` hits at
least one slow request (`1 - 0.99^20 = 18`%). That's why the big websites
watch their p99, and not their average.

#### Other interesting metrics

The summary shows more than the durations, let's look into the
[built-in metrics](https://grafana.com/docs/k6/latest/using-k6/metrics/reference/)
of k6 and pick the ones that matter:

>- `http_reqs`: How many total HTTP requests k6 generated.
>- `http_req_failed`: The rate of failed requests according to setResponseCallback.
>- `iterations`: The aggregate number of times the VUs execute the JS script (the `default` function).
>- `vus`: Current number of active virtual users
>- `http_req_waiting`: Time spent waiting for response from remote host (a.k.a. "time to first byte", or "TTFB").
>
>https://grafana.com/docs/k6/latest/using-k6/metrics/reference/

- `http_reqs`, here `292` requests and `9.24/s` into our first summary: it's
  the throughput, the number of requests per second that our API handled.
  With `10` users that sleep `1` second between two calls, `~10/s` is what we
  expect.
- `http_req_failed`, the rate of failed requests, by default every status
  that is not between `200` and `399`. The line under `http_req_duration`,
  `{ expected_response:true }`, is the same durations but only for the
  requests that did not fail. Keep it in mind: an error is often very fast,
  so a lot of errors can make your durations look better than they are.
- `iterations`, the number of loops of our `default` function. It's the same
  as `http_reqs` here because we do one request per loop.
- `vus` and `vus_max`, the number of virtual users at the end of the test and
  the maximum one. It becomes interesting when this number moves, just after.
- `checks`, our `check` that we saw at the top, as a rate.

The `http_req_waiting` is not into the default summary, you have to ask for the
full one with the `--summary-mode` option:

```shell
k6 run --summary-mode=full script.js
```

```txt
    HTTP
    http_req_blocked...............: avg=42.47µs min=1.35µs  med=4.61µs  max=1.37ms   p(90)=6.69µs  p(95)=8.42µs  p(99)=1.28ms
    http_req_connecting............: avg=7.88µs  min=0s      med=0s      max=373.17µs p(90)=0s      p(95)=0s      p(99)=314.11µs
    http_req_duration..............: avg=50.72ms min=14.54ms med=26.99ms max=961.16ms p(90)=38.44ms p(95)=48.18ms p(99)=744.06ms
      { expected_response:true }...: avg=50.94ms min=14.54ms med=26.99ms max=961.16ms p(90)=38.47ms p(95)=48.66ms p(99)=744.53ms
    http_req_failed................: 0.68% 2 out of 291
    http_req_receiving.............: avg=60.32µs min=12.16µs med=60.55µs max=142.13µs p(90)=87.56µs p(95)=94.37µs p(99)=106.23µs
    http_req_sending...............: avg=15.03µs min=4.68µs  med=13.13µs max=111.5µs  p(90)=19.03µs p(95)=27.23µs p(99)=64.26µs
    http_req_tls_handshaking.......: avg=0s      min=0s      med=0s      max=0s       p(90)=0s      p(95)=0s      p(99)=0s
    http_req_waiting...............: avg=50.65ms min=14.42ms med=26.89ms max=961.09ms p(90)=38.38ms p(95)=48.1ms  p(99)=743.99ms
    http_reqs......................: 291   9.42587/s
```

The `http_req_duration` is the sum of three steps: `sending` (k6 sends the
request), `waiting` (our server works, until the first byte of the answer) and
`receiving` (the rest of the answer arrives). Here `waiting` is almost the
whole duration, the time is spent into our server. If one day your duration is
much bigger than the waiting, the problem is the size of the answer or the
network, not your code.

The others (`blocked`, `connecting`, `tls_handshaking`) are about opening the
connection, they are close to `0` here because k6 keeps its connections open
between two requests.

#### Ramp the load

`10` users is cool, but how many users can our API hold ? Instead of a fixed
number of VUs, k6 can move it during the test with
[stages](https://grafana.com/docs/k6/latest/using-k6/k6-options/reference/#stages):

>A list of VU `{ target: ..., duration: ... }` objects that specify the target
>number of VUs to ramp up or down to for a specific period.
>```js
>export const options = {
>  stages: [
>    { duration: '3m', target: 10 },
>    { duration: '5m', target: 10 },
>    { duration: '10m', target: 35 },
>    { duration: '3m', target: 0 },
>  ],
>};
>```
>
>https://grafana.com/docs/k6/latest/using-k6/k6-options/reference/#stages

Let's replace `vus` and `duration` by our stages, we go up to `50` users in
`20` seconds, then `150`, then `300`, and we come back to `0`:

```js
import http from 'k6/http';
import { sleep, check } from 'k6';

export const options = {
  stages: [
    { duration: '20s', target: 50 },
    { duration: '20s', target: 150 },
    { duration: '20s', target: 300 },
    { duration: '10s', target: 0 },
  ],
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

export default function() {
  let res = http.get('http://localhost:8080/telemetry');
  check(res, { "status is 200": (res) => res.status === 200 });
  sleep(1);
}
```

The summary gives us one number for the whole test, tho now we want to see what
happens over time. k6 comes with a
[web dashboard](https://grafana.com/docs/k6/latest/results-output/web-dashboard/)
that can be exported into an HTML report:

>```shell
>K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT=html-report.html k6 run script.js
>```
>
>https://grafana.com/docs/k6/latest/results-output/web-dashboard/

Those are environment variables and our k6 is into a container, so we give
them to Docker with `-e`, before the name of the image:

```shell
docker run --rm -it --network host -u "$(id -u)" -v "$PWD":/app -w /app \
    -e K6_WEB_DASHBOARD=true \
    -e K6_WEB_DASHBOARD_PORT=-1 \
    -e K6_WEB_DASHBOARD_EXPORT=report.html \
    grafana/k6:2.4.0 run script.js
```

`K6_WEB_DASHBOARD_PORT=-1` disables the live page, we only want the file. At
the end of the `1m10s` you have a `report.html` into your folder, and the
summary already tells us that something happened:

```txt
    http_req_duration..............: avg=179.08ms min=14.2ms med=81.41ms max=4.16s p(90)=394.4ms p(95)=476.23ms p(99)=1.08s
    http_reqs......................: 7381   103.436809/s
```

Open `report.html` with your browser, and look at the first graph,
`HTTP Performance overview`:

- the `Request Rate` grows with the users, until around `200/s`, and then it
  stops growing.
- the `Request Duration p(95)` stays flat around `40`ms, and goes up to more
  than `600`ms when we pass `150` users.

Remember our `compute(5)`: Node.JS does one thing at a time, and `1000`ms
divided by `5`ms is `200` requests per second, not one more. After that, every
new user only waits longer into the queue. That's the limit of our API, and
it's what a load test is made for.

>[!TIP]
>Remove `-e K6_WEB_DASHBOARD_PORT=-1` and open http://localhost:5665 during the
>test to see the same graphs live, k6 waits for you to close the tab before
>ending.

>[!NOTE]
>You can also send the metrics of k6 to the Prometheus of the
>`PROMETHEUS+GRAFANA` workshop with `k6 run -o experimental-prometheus-rw
>script.js`, if Prometheus is launched with the
>`--web.enable-remote-write-receiver` option, see more here:
>https://grafana.com/docs/k6/latest/results-output/real-time/prometheus-remote-write/

#### Define thresholds

Reading a summary is cool, tho we don't want to read it after each test, we
want k6 to tell us if it's good or not. Let's look into the
[thresholds](https://grafana.com/docs/k6/latest/using-k6/thresholds/):

>Thresholds are the pass/fail criteria that you define for your test metrics.
>If the performance of the system under test (SUT) does not meet the
>conditions of your threshold, the test finishes with a failed status.
>```js
>export const options = {
>  thresholds: {
>    http_req_failed: ['rate<0.01'], // http errors should be less than 1%
>    http_req_duration: ['p(95)<200'], // 95% of requests should be below 200ms
>  },
>};
>```
>
>https://grafana.com/docs/k6/latest/using-k6/thresholds/

It's exactly what we want: less than `1`% of errors, and `95` users out of
`100` served in less than `200`ms. Let's put them into our `options`:

```js
import http from 'k6/http';
import { sleep, check } from 'k6';

export const options = {
  stages: [
    { duration: '20s', target: 50 },
    { duration: '20s', target: 150 },
    { duration: '20s', target: 300 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<200'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

export default function() {
  let res = http.get('http://localhost:8080/telemetry');
  check(res, { "status is 200": (res) => res.status === 200 });
  sleep(1);
}
```

```shell
k6 run script.js
```

```txt
  █ THRESHOLDS

    http_req_duration
    ✗ 'p(95)<200' p(95)=532.23ms

    http_req_failed
    ✓ 'rate<0.01' rate=0.53%


  █ TOTAL RESULTS
...
default ✓ [======================================] 000/300 VUs  1m10s
ERRO[0071] thresholds on metrics 'http_req_duration' have been crossed
```

A new `THRESHOLDS` part is at the top of the summary: our errors are fine
(`0.53`%), but the p95 is at `532`ms for `200` allowed, so k6 ends with an
error. You can check the exit code of the last command:

```shell
echo $?
```

```txt
99
```

Any exit code that is not `0` is a failure, this step is super important: into
a CI pipeline, a failed threshold stops the pipeline like a failed unit test.

#### Choose our limit

From there we have two choices: make our API faster (here it would be our
`compute(5)`, or more instances of it behind a load balancer like into the
`K8S` workshop), or accept its limit and write it down. Let's be honest with
our API, we promise our thresholds up to `150` users at the same time, so the
third stage stays at `150`:

```js
import http from 'k6/http';
import { sleep, check } from 'k6';

export const options = {
  stages: [
    { duration: '20s', target: 50 },
    { duration: '20s', target: 150 },
    { duration: '20s', target: 150 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<200'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

export default function() {
  let res = http.get('http://localhost:8080/telemetry');
  check(res, { "status is 200": (res) => res.status === 200 });
  sleep(1);
}
```

And if your API is still running, just launch it !

```shell
k6 run script.js
```

```txt
  █ THRESHOLDS

    http_req_duration
    ✓ 'p(95)<200' p(95)=65.21ms

    http_req_failed
    ✓ 'rate<0.01' rate=0.61%
```
