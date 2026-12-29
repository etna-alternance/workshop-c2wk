# Cheat sheet for SonarQube

## SonarQube

### Preamble

[SonarQube](https://www.sonarsource.com/products/sonarqube/) is a server that
analyzes the whole project, not file by file like a linter: it keeps the
history, computes how much code is duplicated, how much is covered by the
tests, looks for security problems, and gives a verdict named the quality gate:
passed or failed.

Said more simply: the linters are the spell checkers on your machine, SonarQube
is the teacher that reads the whole copy and gives the mark. Without it, a
linter only sees one file at a time and never runs anything, so nobody sees
that a quarter of the code is a copy and paste, that half of it is never run by
a test, or that a secret is into the code. With it, all of that becomes a number
and a gate that can refuse a project. The price: a server to run and a
scanner to launch, so for a small project that you write alone, a linter and the
coverage of your tests are enough.

In this workshop we will start the `Community Build` of SonarQube in Docker,
analyze the shop project of the [Linters workshop](../LINTERS/README.md) with
the scanner, see what it finds that a linter did not, fail its quality gate, fix
the project and pass it.

### Workshop

#### The project

I'm using the project of the [Linters workshop](../LINTERS/README.md), as it
ends after its fixes, so here are its files again. Let's create a `sonarqube`
folder and set up its `Node.JS` project in one go:

```shell
mkdir sonarqube
cd sonarqube
npm init -y
npm pkg set type=module scripts.start="node server.js" scripts.test="node --test"
npm i express
printf 'node_modules\nlcov.info\n' > .gitignore
```

`npm init -y` writes the `package.json`, `npm pkg set` fills it (`type=module`
lets us use `import`, and `scripts.test` is the test runner of Node.JS), `npm i
express` installs Express and the last line tells `git` to forget
`node_modules` and the coverage report that we will write later. Now the 5
files of the shop (the first line of each block, like `// cart.js`, is only the
name of the file, don't copy it), with what is wrong into them on purpose: a
pyramid of `if` into `shipping.js`, a route copied and pasted and a token of
GitHub (a fake one) left into `app.js`:

```js
// cart.js
export const total = (items) => {
    let result = 0

    for (const item of items) {
        if (item.quantity < 0) {
            throw new Error('quantity must be positive')
        }

        result += item.price * item.quantity
    }

    return Math.round(result * 100) / 100
}
```

```js
// cart.test.js
import { test } from 'node:test'
import assert from 'node:assert'

import { total } from './cart.js'

test('total of 2 items', () => {
    assert.strictEqual(
        total([
            { price: 10, quantity: 2 },
            { price: 5, quantity: 1 },
        ]),
        25,
    )
})

test('a negative quantity is refused', () => {
    assert.throws(() => {
        total([{ price: 10, quantity: -1 }])
    })
})
```

```js
// shipping.js
export const shipping = (weight, country, express) => {
  if (weight > 0) {
    if (country === 'FR') {
      if (express) {
        if (weight <= 20) {
          return 15
        } else {
          return 30
        }
      } else {
        if (weight <= 20) {
          return 5
        } else {
          return 10
        }
      }
    } else {
      if (express) {
        if (weight <= 20) {
          return 40
        } else {
          return 80
        }
      } else {
        if (weight <= 20) {
          return 20
        } else {
          return 40
        }
      }
    }
  }
  return 0
}
```

```js
// app.js
import express from 'express'
import { total } from './cart.js'
import { shipping } from './shipping.js'

export const app = express()

const adminToken = "ghp_aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1eF3hJ5";

app.get('/quote', (req, res) => {
    const items = JSON.parse(req.query.items || '[]')
    const amount = total(items)
    const delivery = shipping(Number(req.query.weight), req.query.country, req.query.express === 'yes')
    const tax = amount * 0.2
    const all = amount + tax + delivery
    const label = `Quote for ${  items.length  } items`
    const rounded = Math.round(all * 100) / 100
    return res.status(200).json({ label, amount, tax, delivery, all, rounded })
})

app.get('/invoice', (req, res) => {
    const items = JSON.parse(req.query.items || '[]')
    const amount = total(items)
    const delivery = shipping(Number(req.query.weight), req.query.country, req.query.express === 'yes')
    const tax = amount * 0.2
    const all = amount + tax + delivery
    const label = `Invoice for ${  items.length  } items`
    const rounded = Math.round(all * 100) / 100
    return res.status(200).json({ label, amount, tax, delivery, all, rounded })
})

app.get('/admin', (req, res) => {
    if (req.query.token === adminToken) {
        return res.sendStatus(200)
    }
    return res.sendStatus(401)
})
```

```js
// server.js
import { app } from './app.js'

const port = process.env.PORT || 8080

app.listen(port, () => {
    console.log('server started on port', port)
})
```

Let's check that the tests are green:

```shell
npm test
```

#### Start SonarQube

Let's look into the [documentation](https://docs.sonarsource.com/sonarqube-community-build/server-installation/from-docker-image/set-up-and-start-container),
the `docker run` example publishes the port like this:

> -p 9000:9000

And the same page says that the embedded database `H2` is only for test
purposes, which is exactly our case. Let's write it as a `compose.yml`, with the
version that we tested and 3 named volumes (the data, the plugins and the logs).
With `127.0.0.1` only our machine can open it, not the whole network:

```yml
# compose.yml
services:
    sonarqube:
        image: sonarqube:26.12.0.136340-community
        ports:
            - '127.0.0.1:9000:9000'
        volumes:
            - sonarqube_data:/opt/sonarqube/data
            - sonarqube_extensions:/opt/sonarqube/extensions
            - sonarqube_logs:/opt/sonarqube/logs

volumes:
    sonarqube_data:
    sonarqube_extensions:
    sonarqube_logs:
```

```shell
docker compose up -d
until curl -s localhost:9000/api/system/status | grep -q '"UP"'; do sleep 5; done
curl -s localhost:9000/api/system/status
```

SonarQube is not ready the second it starts (until then `curl` shows nothing,
its `-s` hides the `connection refused`), it takes about 25 seconds until the
status is `UP`:

```txt
{"id":"147B411E-AaKEYvoctsPcTNGSjqRE","version":"26.12.0.136340","status":"UP"}
```

>[!WARNING]
>On `Linux` SonarQube embeds a search engine that needs `vm.max_map_count` to
>be at least `262144`, check it with `sysctl vm.max_map_count`. If it is lower,
>the container stops by itself a few seconds after the start, see the
>[prerequisites](https://docs.sonarsource.com/sonarqube-community-build/server-installation/from-docker-image/prepare-installation).

#### Configure it with the API

Everything that can be clicked into SonarQube can also be done with its web API,
and the API is much easier to copy into a workshop. The login of a new
SonarQube is `admin` and its password is `admin`, and it refuses to be used
like that, so let's change it first (it asks for 12 characters, an uppercase
and a digit, so `etna-password` is not enough):

```shell
curl -s -u admin:admin -X POST localhost:9000/api/users/change_password -d login=admin -d previousPassword=admin -d password=Etna-password1
```

The scanner needs a token to send its report, let's ask for one and keep it
into a variable (the `sed` only extracts the token from the answer):

```shell
export SONAR_TOKEN=$(curl -s -u admin:Etna-password1 -X POST localhost:9000/api/user_tokens/generate -d name=scanner | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
echo $SONAR_TOKEN
```

```txt
squ_6ea6adc212d2f7849c3d36e56343af94705130dd
```

The token is also a way to log in for `curl`: it is the user, and the password
is empty (`-u "$SONAR_TOKEN:"`).

Two more settings before the first analysis. By default this version uses the
profile `Sonar way core` (the list of rules, 200 of them for `JavaScript`),
it's a small one, so let's switch to `Sonar way extended` (252 rules, with more
of them about security and complexity):

```shell
curl -s -u "$SONAR_TOKEN:" -X POST localhost:9000/api/qualityprofiles/set_default -d language=js -d "qualityProfile=Sonar way extended"
```

The other one is the quality gate: the default `Sonar way` only judges the new
code, the lines that you changed since the last version. It's a great idea for
a team (it's called Clean as You Code), but our first analysis has no "before",
so it would say nothing at all. We will make our own gate that judges the whole
project, with 4 conditions:

```shell
curl -s -u "$SONAR_TOKEN:" -X POST localhost:9000/api/qualitygates/create -d name=etna
curl -s -u "$SONAR_TOKEN:" -X POST localhost:9000/api/qualitygates/create_condition -d gateName=etna -d metric=coverage -d op=LT -d error=80
curl -s -u "$SONAR_TOKEN:" -X POST localhost:9000/api/qualitygates/create_condition -d gateName=etna -d metric=duplicated_lines_density -d op=GT -d error=3
curl -s -u "$SONAR_TOKEN:" -X POST localhost:9000/api/qualitygates/create_condition -d gateName=etna -d metric=vulnerabilities -d op=GT -d error=0
curl -s -u "$SONAR_TOKEN:" -X POST localhost:9000/api/qualitygates/create_condition -d gateName=etna -d metric=code_smells -d op=GT -d error=0
curl -s -u "$SONAR_TOKEN:" -X POST localhost:9000/api/qualitygates/set_as_default -d name=etna
```

Read each condition as "fail if...": the coverage is under 80%, more than 3% of
the lines are duplicated, there is at least 1 vulnerability or at least 1 code
smell (a code smell is a code that works but will hurt the next one that reads
it).

#### The scanner

SonarQube only receives reports, the one who reads our code is the scanner. It
has an official image, the
[documentation](https://docs.sonarsource.com/sonarqube-community-build/analyzing-source-code/scanners/sonarscanner)
gives the `docker run` line (`sonarsource/sonar-scanner-cli`, the URL of the
server, the token and our code mounted into `/usr/src`). We will use it with
the version pinned and the network of the host, to reach our `localhost:9000`.
Before that, it needs the name of the project, that's the job of the
`sonar-project.properties` file at the root of the project:

```properties
# sonar-project.properties
sonar.projectKey=sonarqube
sonar.sources=.
sonar.exclusions=node_modules/**
sonar.test.inclusions=**/*.test.js
sonar.javascript.lcov.reportPaths=lcov.info
```

`sonar.sources=.` is what is analyzed (without `node_modules`),
`sonar.test.inclusions` tells which files are tests (they are not analyzed like
the real code), and the last line is where to find the coverage: SonarQube does
not run the tests, it only reads their report. `Node.JS` can write it in the
`lcov` format (a text file that says which lines were run by the tests), so
let's add a script and launch it:

```shell
npm pkg set scripts.coverage="node --test --experimental-test-coverage --test-coverage-exclude='**/*.test.js' --test-reporter=lcov --test-reporter-destination=lcov.info"
npm run coverage
```

Now we can launch the analysis:

```shell
docker run --rm --network host \
    -e SONAR_HOST_URL=http://localhost:9000 -e SONAR_TOKEN \
    -v "$PWD:/usr/src" sonarsource/sonar-scanner-cli:12.5.0.4351_8.5.0
```

>[!WARNING]
>`--network host` works as it is on Linux only. With Docker Desktop (Mac or
>Windows) remove it, and use
>`-e SONAR_HOST_URL=http://host.docker.internal:9000`.

```txt
...
14:23:48.347 INFO  Quality profile for js: Sonar way extended
...
14:23:53.118 INFO  4 source files to be analyzed
...
14:23:53.334 INFO  ANALYSIS SUCCESSFUL, you can find the results at: http://localhost:9000/dashboard?id=sonarqube
...
14:23:53.435 INFO  EXECUTION SUCCESS
14:23:53.435 INFO  Total time: 7.752s
```

It's a long log (the first time it also downloads the `Node.JS` that it uses
for the `JavaScript`), so we only keep what matters: the profile that we chose,
the 4 `JavaScript` files analyzed (the real code, our tests are not counted),
and the success. The project did not exist, the first analysis created it.

#### What SonarQube finds

SonarQube still has to process the report after the scanner has finished, so
wait a few seconds before asking for the verdict (if you get `"status":"NONE"`,
you were too fast):

```shell
sleep 10
curl -s -u "$SONAR_TOKEN:" "localhost:9000/api/qualitygates/project_status?projectKey=sonarqube"
```

```txt
{"projectStatus":{"status":"ERROR","conditions":[{"status":"ERROR","metricKey":"coverage","comparator":"LT","errorThreshold":"80","actualValue":"29.7"},{"status":"ERROR","metricKey":"duplicated_lines_density","comparator":"GT","errorThreshold":"3","actualValue":"24.5"},{"status":"ERROR","metricKey":"code_smells","comparator":"GT","errorThreshold":"0","actualValue":"1"},{"status":"ERROR","metricKey":"vulnerabilities","comparator":"GT","errorThreshold":"0","actualValue":"2"}],"ignoredConditions":false,"caycStatus":"over-compliant"}}
```

The 4 conditions are red, `ERROR`, and ESLint was happy with this exact
code. It's easier to read into a browser, so open
[http://localhost:9000](http://localhost:9000), log in with `admin` and
`Etna-password1`, click on the project `sonarqube`, then into the menu on the
left on `Analysis` > `Summary`, and here is the tab `Overall Code`:

![The summary of the project, the quality gate is failed](images/sonar-summary.png)

>[!NOTE]
>The screenshots come from `Firefox` and the version `26.12` of SonarQube, the
>labels can change with the versions.

So what did SonarQube see that ESLint did not:

- `Coverage`, 29.7% of the lines are run by our tests: ESLint never runs
  anything, and never reads the tests.
- `Duplicated Lines`, 24.5% of the lines: our two routes that are the same, a
  linter reads a file line by line, it does not compare the code with itself.
- `Code smells`, 1: the `shipping` function is a nightmare to read, the click
  path is the `Issues` link of the top bar.
- `Vulnerabilities`, 2: the token of GitHub that we left into the code, and
  Express that tells everybody which framework we use.

![The 3 issues of the project](images/sonar-issues.png)

The 3 issues, from the top: `Make sure this GitHub token gets revoked...` is the
hardcoded secret (SonarQube knows the format of the tokens of GitHub, even if
ours is fake), `This framework implicitly discloses version information...` is
the header `X-Powered-By: Express` that anybody can read, and `Refactor this
function to reduce its Cognitive Complexity from 32 to the 15 allowed.` is our
pyramid of `if`: the cognitive complexity is a score that grows with each `if`
and grows more when they are inside each other.

#### Fix it

Let's go in the order of the issues. First the token, it must never be in the
code, **NEVER**. Even if we remove it now, it stays in the history of `git`, so
a real token must be revoked on GitHub. We read it from the environment, like
the port of `server.js`.

Then the duplication, a function `buildQuote` does the common part, and each
route only gives its title. And Express does not tell its name anymore thanks
to `app.disable('x-powered-by')`. The `app.js` becomes:

```js
// app.js
import express from 'express'

import { total } from './cart.js'
import { shipping } from './shipping.js'

export const app = express()

app.disable('x-powered-by')

const buildQuote = (query, title) => {
    const items = JSON.parse(query.items || '[]')
    const amount = total(items)
    const delivery = shipping(
        Number(query.weight),
        query.country,
        query.express === 'yes',
    )
    const tax = amount * 0.2
    const all = amount + tax + delivery
    const label = `${title} for ${items.length} items`
    const rounded = Math.round(all * 100) / 100

    return { label, amount, tax, delivery, all, rounded }
}

app.get('/quote', (req, res) => {
    return res.status(200).json(buildQuote(req.query, 'Quote'))
})

app.get('/invoice', (req, res) => {
    return res.status(200).json(buildQuote(req.query, 'Invoice'))
})

app.get('/admin', (req, res) => {
    const adminToken = process.env.ADMIN_TOKEN

    if (adminToken && req.query.token === adminToken) {
        return res.sendStatus(200)
    }

    return res.sendStatus(401)
})
```

We test that `adminToken` is not empty, otherwise a request without any token
would be equal to an `undefined` token, and we would let everybody in.

For `shipping.js`, the price only depends on the country, express or not, and
the weight, so we put the prices into a table and keep only the weight into
`if`:

```js
// shipping.js
const prices = {
    FR: { normal: 5, express: 15 },
    other: { normal: 20, express: 40 },
}

export const shipping = (weight, country, express) => {
    if (!(weight > 0)) {
        return 0
    }

    const { normal, express: fast } = prices[country] ?? prices.other
    const price = express ? fast : normal

    return weight <= 20 ? price : price * 2
}
```

And the coverage, we need tests for the shipping and for the routes, the same
way as into the unit tests workshop:

```js
// shipping.test.js
import { test } from 'node:test'
import assert from 'node:assert'

import { shipping } from './shipping.js'

test('a light parcel', () => {
    assert.strictEqual(shipping(2, 'FR', false), 5)
    assert.strictEqual(shipping(2, 'FR', true), 15)
    assert.strictEqual(shipping(2, 'US', false), 20)
})

test('a heavy parcel costs twice', () => {
    assert.strictEqual(shipping(30, 'FR', false), 10)
})

test('no weight, no shipping', () => {
    assert.strictEqual(shipping(0, 'FR', false), 0)
    assert.strictEqual(shipping(NaN, 'FR', false), 0)
})
```

```js
// app.test.js
import { test, after } from 'node:test'
import assert from 'node:assert'

import { app } from './app.js'

const server = app.listen(0)
const base = `http://localhost:${server.address().port}`
const items = JSON.stringify([{ price: 10, quantity: 2 }])

after(() => server.close())

test('GET /quote answers a quote', async () => {
    const res = await fetch(`${base}/quote?items=${items}&weight=1&country=FR`)
    const body = await res.json()

    assert.strictEqual(res.status, 200)
    assert.strictEqual(body.label, 'Quote for 1 items')
    assert.strictEqual(body.all, 29)
})

test('GET /invoice answers an invoice', async () => {
    const res = await fetch(
        `${base}/invoice?items=${items}&weight=30&country=FR`,
    )
    const body = await res.json()

    assert.strictEqual(body.label, 'Invoice for 1 items')
    assert.strictEqual(body.delivery, 10)
})

test('GET /admin needs the token of the environment', async () => {
    process.env.ADMIN_TOKEN = 'secret'

    const good = await fetch(`${base}/admin?token=secret`)
    const bad = await fetch(`${base}/admin?token=nope`)

    assert.strictEqual(good.status, 200)
    assert.strictEqual(bad.status, 401)
})
```

Before sending it to SonarQube, the tests must still be green:

```shell
npm test
```

Now we can launch the whole thing again (the tests with their report, then the
scanner), and ask for the verdict:

```shell
npm run coverage
docker run --rm --network host \
    -e SONAR_HOST_URL=http://localhost:9000 -e SONAR_TOKEN \
    -v "$PWD:/usr/src" sonarsource/sonar-scanner-cli:12.5.0.4351_8.5.0
sleep 10
curl -s -u "$SONAR_TOKEN:" "localhost:9000/api/qualitygates/project_status?projectKey=sonarqube"
```

```txt
{"projectStatus":{"status":"OK","conditions":[...],"ignoredConditions":false,"caycStatus":"over-compliant"}}
```

The quality gate is `OK` (the `[...]` hides our 4 conditions, plus the `new_*`
ones that SonarQube adds from the second analysis): refresh the summary into the
browser, the red `Failed` became a green `Passed`, with the coverage over 80%
(95.8% for us) and nothing duplicated. And if you want to start again from
nothing:

```shell
docker compose down -v
```
