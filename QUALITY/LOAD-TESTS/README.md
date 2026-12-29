# Cheat sheet for Load testing

## k6

### Preamble

Load testing is the process of putting demand on a system and measuring its
response, to know how it behaves under a normal load and under a peak.

[k6](https://k6.io) (or Grafana k6) is an open source load testing tool: you
write your test in JavaScript, k6 plays it with as many virtual users as you
want at the same time, and at the end it gives you a summary of what happened.

Why test it ? Without a load test, you learn the limit of your API the day
your users find it. A `curl` gives you the time of one request, not what
happens when `300` users call at the same time, and an average hides the slow
requests that some of them live. The price: the numbers are only true for the
machine that runs the test (here ours, where k6 and the API share the same
CPU), and a test is only as realistic as the script you write.

In this workshop we will create a small telemetry API with `Node.JS` that
answers random numbers, hit it with `10` then `300` virtual users from the
official Docker image of k6, learn how to read the p50, p95 and p99 of the
summary, and make the test fail when our API is too slow.

### Workshop

Let's set up the Node.JS project in one block:

```shell
npm init -y
npm pkg set type=module
npm i express
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` lets us
use `import`, and `npm i` installs [Express](https://expressjs.com/).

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

#### Generate the test script

A `curl` gives us the time of one request, tho to know how our API really
behaves we need thousands of requests, from a lot of users at the same time,
and someone to compute the numbers for us. That's the job of k6.

Let's look into the [k6 documentation](https://grafana.com/docs/k6/latest/get-started/running-k6/),
there is a `docker` tab for each command, so nothing to install:

>```shell
>docker run --rm -u $(id -u) -v $PWD:/app -w /app grafana/k6 new
>```
>
>https://grafana.com/docs/k6/latest/get-started/running-k6/

It shares our folder with the container, so k6 can write the new script into
it. We don't want to remember this long command, so let's make an alias to use
k6 as if it was installed on our machine:

```shell
alias k6='docker run --rm -it --network host -u "$(id -u)" -v "$PWD":/app -w /app grafana/k6:2.4.0'
```

We will not overexplain every Docker option, but those ones matter here:

- `-v "$PWD":/app -w /app`, our current folder is shared with the container
  and k6 works into it.
- `-u "$(id -u)"`, k6 runs with our user, otherwise it has no right to write
  into our folder.
- `--network host`, the container uses the network of our machine, so
  `localhost:8080` from k6 point of view is our API.
- `--rm -it`, the container is removed at the end, and k6 gets our terminal to
  draw its progress bar.

>[!WARNING]
>The alias only lives into your current terminal, create it again if you open
>another one. And `--network host` works as it is on Linux only: with Docker
>Desktop (Mac or Windows) enable it into `Settings` > `Resources` > `Network`
>(version `4.34` and later), or remove the option and use
>`host.docker.internal` instead of `localhost` into the script.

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

    checks_total.......: 293     9.499117/s
    checks_succeeded...: 100.00% 293 out of 293
    checks_failed......: 0.00%   0 out of 293

    ✓ status is 200

    HTTP
    http_req_duration..............: avg=46.91ms min=14.66ms med=27.12ms max=998.95ms p(90)=35.68ms p(95)=40.1ms
      { expected_response:true }...: avg=46.91ms min=14.66ms med=27.12ms max=998.95ms p(90)=35.68ms p(95)=40.1ms
    http_req_failed................: 0.00% 0 out of 293
    http_reqs......................: 293   9.499117/s

    EXECUTION
    iteration_duration.............: avg=1.04s   min=1.01s   med=1.02s   max=1.99s    p(90)=1.03s   p(95)=1.04s
    iterations.....................: 293   9.499117/s
    vus............................: 10    min=10       max=10
    vus_max........................: 10    min=10       max=10

    NETWORK
    data_received..................: 82 kB 2.7 kB/s
    data_sent......................: 23 kB 750 B/s




default ✓ [======================================] 10 VUs  30s
```

Your numbers will be a bit different, our API is random, but the shape will be
the same. The top part is what k6 was asked to do: `10 looping VUs for 30s`.
Then the `TOTAL RESULTS` are grouped by family (`HTTP`, `EXECUTION`,
`NETWORK`), and the first lines are our `check`: all the answers were a `200`
this time, even if our API fails `1` request out of `200`, so you may see some
failures on your side.

Also, look at the last line, the test is `✓` even if a check failed. A check
only counts, it never fails a test, we will come back into this later.

`http_reqs` is the throughput: `293` requests, `9.5` per second. It's what we
expect, `10` users that sleep `1` second between two calls.

#### Read the percentiles

Let's focus into the line that matters the most, the time of our requests:

```txt
http_req_duration..............: avg=46.91ms min=14.66ms med=27.12ms max=998.95ms p(90)=35.68ms p(95)=40.1ms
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

So the p95 reads "`95` requests out of `100` took less than `40.1`ms", and the
`5` others took more.

Now look at `avg` and `med`, the average is almost twice the median. Who waited
`47`ms ? Basically nobody: most of the users waited around `27`ms, and a few
waited almost one second. Those few slow requests pull the average up, it's
why we say that the average lies, and why we read percentiles instead.

The slow requests are `3` out of `100`, they are after the p95, so we
don't see them here (our `max` shows one) and k6 doesn't show more by default.
Let's look into the [options of k6](https://grafana.com/docs/k6/latest/using-k6/k6-options/reference/#summary-trend-stats):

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
http_req_duration..............: avg=56.38ms min=14.96ms med=28.25ms max=960.72ms p(90)=38.04ms p(95)=53.53ms p(99)=900.25ms
```

Here they are: `28`ms for the p50, `54`ms for the p95, and `900`ms for the p99.
`1` request out of `100` takes that long, it's what we call the tail latency.
And this time the average (`56`ms) is above the p95: it's more than what `95`
requests out of `100` took, so it describes nobody.

`1` out of `100` seems nothing, but keep in mind that one page often calls an
API many times: with `20` calls per page, almost `1` user out of `5` hits at
least one slow request (`1 - 0.99^20 = 18`%). That's why the big websites
watch their p99, and not their average.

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

Let's run it, it takes `1m10s`:

```shell
k6 run script.js
```

```txt
    http_req_duration..............: avg=175.27ms min=14.49ms med=75.17ms max=3.77s p(90)=383.37ms p(95)=523.73ms p(99)=1.03s
    http_req_failed................: 0.44%  33 out of 7402
    http_reqs......................: 7402   104.395689/s
```

The p95 was `54`ms with `10` users, it's now `524`ms, and the slowest request
waited almost `4` seconds. Remember our `compute(5)`: Node.JS does one thing at
a time, and `1000`ms divided by `5`ms is `200` requests per second, not one
more. After that, every new user only waits longer into the queue. That's the
limit of our API, and it's what a load test is made for.

>[!NOTE]
>k6 can also draw those numbers over time, with its
>[web dashboard](https://grafana.com/docs/k6/latest/results-output/web-dashboard/)
>(`K6_WEB_DASHBOARD=true`, and `K6_WEB_DASHBOARD_EXPORT=report.html` writes a
>report), or send them to the Prometheus of the `PROMETHEUS+GRAFANA` workshop.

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

It's exactly what we want: less than `1`% of errors, and `95` requests out of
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
    ✗ 'p(95)<200' p(95)=483.25ms

    http_req_failed
    ✓ 'rate<0.01' rate=0.40%


  █ TOTAL RESULTS
...
default ✓ [======================================] 000/300 VUs  1m10s
ERRO[0070] thresholds on metrics 'http_req_duration' have been crossed
```

A new `THRESHOLDS` part is at the top of the summary: our errors are fine
(`0.40`%), but the p95 is at `483`ms for `200` allowed, so k6 ends with an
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
    ✓ 'p(95)<200' p(95)=89.39ms

    http_req_failed
    ✓ 'rate<0.01' rate=0.42%
```
