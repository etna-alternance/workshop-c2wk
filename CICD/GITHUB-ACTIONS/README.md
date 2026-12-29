# Cheat sheet for GitHub Actions

## GitHub Actions

### Preamble

CI/CD is the combined practices of continuous integration (CI) and continuous
delivery (CD).

Said more simply: each time someone pushes code, a machine that is not yours
takes the project, installs it and launches the tests (the CI), and if
everything is fine it builds what must be delivered (the CD). Nobody has to
think about it, and "it works on my machine" is not an answer anymore.

Why do we need it ? Without it the tests are launched when somebody remembers
to, on their own laptop, with their own version of Node.JS, and a broken
commit is found by the colleague who pulls it, or by the users. With it, the
same clean machine does the same steps on every push, and the result is
visible by the whole team next to the commit. The price: one more file to
maintain, a push to see the result (the machine is not yours, so a mistake
into the file costs a full round trip), and a machine that is lent by someone
else, with a quota of minutes.

[GitHub Actions](https://docs.github.com/en/actions) is the tool of GitHub for
this, everything is described into a file that lives into the repository.

In this workshop we will create a small `Node.JS` API with one test, launch
this test on every push, break it to see what happens, then host our own registry
and our own runner on a VM, to build the Docker image of the API, store it and
launch it.

### Workshop

Initialize the Node.JS project creating the `package.json` and install
[Express](https://expressjs.com/):

```shell
npm init -y
npm pkg set type=module
npm i express
```

#### Define the project

We need something to test, so let's create a `sum.js` file with one function:

```js
export const sum = (a, b) => {
    return a + b
}
```

And a `sum.test.js` file next to it, Node.JS has its own test runner so we
have nothing to install:

```js
import test from 'node:test'
import assert from 'node:assert'

import { sum } from './sum.js'

test('sum of 1 and 2 is 3', () => {
    assert.strictEqual(sum(1, 2), 3)
})
```

Then a `server.js` file that uses our function into a route:

```js
import express from 'express'

import { sum } from './sum.js'

const app = express()
const port = process.env.PORT || 8080

app.get('/sum', (req, res) => {
    const a = Number(req.query?.a) || 0
    const b = Number(req.query?.b) || 0

    return res.status(200).json({ result: sum(a, b) })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

If you look into the `package.json`, there is a `test` script that only
prints an error, let's replace it by the test runner of Node.JS:

```shell
npm pkg set scripts.test="node --test"
```

```shell
npm test
```

```txt
> cicd@1.0.0 test
> node --test

✔ sum of 1 and 2 is 3 (1.695289ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 49.13
```

`node --test` launches every file ending with `.test.js`, here our only one,
and it passes.

#### Push it on GitHub

Create an empty private repository on GitHub (without README), then push the
project into it, replace the url by yours:

```shell
echo "node_modules" > .gitignore
git init -b main
git add .
git commit -m "add: sum api"
git remote add origin git@github.com:<your-name>/<your-repo>.git
git push -u origin main
```

>[!NOTE]
>The url starting with `git@` needs an SSH key on your GitHub account. If you
>don't have one (`Permission denied (publickey)`), follow
>[this page](https://docs.github.com/en/authentication/connecting-to-github-with-ssh).
>
>And if `git commit` answers `Author identity unknown`, tell git who you are
>with `git config --global user.name "<your-name>"` and
>`git config --global user.email "<your-email>"`, then commit again.

The code is on GitHub, tho nothing happens yet, GitHub has no idea of what to
do with it.

#### Define the workflow

GitHub reads every file that is into the `.github/workflows` folder of the
repository. It keeps starter files for each language into the
[starter-workflows](https://github.com/actions/starter-workflows) repository,
so let's take the Node.JS one:

```shell
mkdir -p .github/workflows
curl -o .github/workflows/ci.yml https://raw.githubusercontent.com/actions/starter-workflows/main/ci/node.js.yml
```

Here is what you have into the file:

```yaml
# This workflow will do a clean installation of node dependencies, cache/restore them, build the source code and run tests across different versions of node
# For more information see: https://docs.github.com/en/actions/automating-builds-and-tests/building-and-testing-nodejs

name: Node.js CI

on:
  push:
    branches: [ $default-branch ]
  pull_request:
    branches: [ $default-branch ]

jobs:
  build:

    runs-on: ubuntu-latest

    strategy:
      matrix:
        node-version: [18.x, 20.x, 22.x]
        # See supported Node.js release schedule at https://nodejs.org/en/about/releases/

    steps:
    - uses: actions/checkout@v4
    - name: Use Node.js ${{ matrix.node-version }}
      uses: actions/setup-node@v4
      with:
        node-version: ${{ matrix.node-version }}
        cache: 'npm'
    - run: npm ci
    - run: npm run build --if-present
    - run: npm test
```

It does more than we need: it launches everything on 3 versions of Node.JS
(the `matrix`), keeps a cache and tries to build the project. Let's remove
that, launch it on every push, and rename the job:

```yaml
name: Node.js CI

on:
  push:

jobs:
  test:

    runs-on: ubuntu-latest

    steps:
    - uses: actions/checkout@v7
    - uses: actions/setup-node@v7
      with:
        node-version: 26
    - run: npm ci
    - run: npm test
```

Much more simple to read, so here what stays:

- `on`, when the workflow is launched, here on every `push`.
- `jobs`, the list of things to do, we have only one, `test`.
- `runs-on`, the machine that GitHub lends us for the job, an Ubuntu that is
  created for us and destroyed at the end.
- `steps`, what the job does, in order. A step is either a `uses` (a piece of
  workflow written by someone else, an "action") or a `run` (a command, as
  into your terminal).

So our job takes the code of the repository (`actions/checkout`), installs
Node.JS 26 (`actions/setup-node`), installs the packages and launches the
tests. Exactly what you would do on a new machine.

>[!NOTE]
>The number after the `@` is the version of the action, I've put the latest
>ones, the starter file is a bit late. You can find them on the page of each
>action, for example https://github.com/actions/checkout
>
>And `npm ci` is the same as `npm i` but it installs exactly what is into the
>`package-lock.json`, so this file must be committed.

Now push it:

```shell
git add .
git commit -m "add: ci workflow"
git push
```

Open the `Actions` tab of your repository, the workflow is running, and after
a few seconds it's green.

#### Break the test

A pipeline that is always green proves nothing, so let's break our function,
replace the `+` by a `-` into the `sum.js`:

```js
export const sum = (a, b) => {
    return a - b
}
```

And push it without launching the tests, as someone in a hurry would do:

```shell
git add .
git commit -m "fix: sum"
git push
```

Go back into the `Actions` tab, this time it's red. Click on the workflow and
then on the `test` job to read what happened (the log below is shortened, the
real one also has a stack trace):

```txt
✖ sum of 1 and 2 is 3 (1.603175ms)
ℹ tests 1
ℹ suites 0
ℹ pass 0
ℹ fail 1

✖ failing tests:

test at sum.test.js:6:1
✖ sum of 1 and 2 is 3 (1.603175ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

  -1 !== 3
```

Everything is into the log: which test, which line, and what it received.
This is the whole point of the CI: we never launched the tests ourselves, and
the bug is still caught on the push, where everybody can see it, instead of
being discovered in production.

Put the `+` back, push again and wait for the green.

#### Build the image

Our code is tested, now let's deliver it. First we need a `Dockerfile`:

```dockerfile
FROM node:26-alpine

WORKDIR /app

COPY package.json .

RUN npm i

COPY server.js sum.js ./

EXPOSE 8080

CMD ["node", "server.js"]
```

#### Our own registry

An image that stays into the pipeline is useless, it must be stored somewhere
from where any machine can take it: it's the job of a registry. Docker Hub is
one, GitHub and GitLab have theirs, tho your network can block them, or you don't
want to send your code outside. A registry is only a small server, and it exists
as an image, so let's host our own.

For this we need a machine that stays on, with Docker on it: your VM. It can be a
VM of your school, or the ones of the [VAGRANT](../../INFRASTRUCTURE/VAGRANT/README.md)
workshop with Docker installed by the
[ANSIBLE](../../INFRASTRUCTURE/ANSIBLE/README.md) one.

>[!NOTE]
>No VM ? Your own Linux with Docker does the same job, launch the commands "on the
>VM" on your machine.

Let's look into the
[documentation of the registry](https://distribution.github.io/distribution/about/deploying/):

>```shell
>docker run -d -p 5000:5000 --restart=always --name registry registry:3
>```
>
>https://distribution.github.io/distribution/about/deploying/#run-a-local-registry

Connect yourself to your VM with `ssh`, and let's write the same thing into a
`compose.yml`, in a folder named `vm`:

```yaml
# vm/compose.yml
services:
  registry:
    image: registry:3
    restart: always
    ports:
      - "127.0.0.1:5000:5000"
    volumes:
      - registry-data:/var/lib/registry

volumes:
  registry-data:
```

- `registry-data`, a named volume, so the images survive if we remove the
  container.
- `127.0.0.1:5000`, only the VM itself can open it. Our registry has no password
  and no HTTPS, so **NEVER** open it to the network like this. And we don't need
  to: the machine that builds and the machine that launches are the same one.

```shell
docker compose up -d
```

The registry has no page to look at, it's an API, so let's ask it what it has:

```shell
curl http://localhost:5000/v2/_catalog
```

```txt
{"repositories":[]}
```

Nothing, for now.

#### Our own runner

Who will put an image into this registry ? The machines that launch the jobs are
called the runners, and until now we used the ones that GitHub lends us
(`ubuntu-latest`). They can't reach our VM. So let's do the opposite and make our
VM a runner.

The interesting part is that nobody has to reach the VM from outside: it's the
runner that calls GitHub and waits for a job, the VM only needs to go out on
internet.

>[!WARNING]
>Whoever can push into the repository can now launch commands on your VM. Be sure
>that your repository is private, on a public one anybody could send a pull request
>with whatever he wants into the workflow. GitHub says it too:
>
>> We recommend that you only use self-hosted runners with private repositories.
>
>https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/add-runners

Into your repository open `Settings` > `Actions` > `Runners`, click on `New
self-hosted runner` and choose `Linux`. GitHub gives you all the commands with your
token already into them, launch them on the VM, with your normal user (not with
`sudo`, the runner refuses it). They look like this:

```shell
mkdir actions-runner && cd actions-runner
curl -o actions-runner-linux-x64.tar.gz -L https://github.com/actions/runner/releases/download/v<version>/actions-runner-linux-x64-<version>.tar.gz
tar xzf ./actions-runner-linux-x64.tar.gz
./config.sh --url https://github.com/<your-name>/<your-repo> --token <your token>
```

`config.sh` asks a few questions, `Enter` for all of them is fine. Your user must be
able to use Docker without `sudo`, check it with `docker ps` (if not, the `Install
Docker` part of the ANSIBLE workshop explains how). Then launch it:

```shell
./run.sh
```

It waits with a `Listening for Jobs`, leave it open. The runner is now into the
list of `Settings` > `Actions` > `Runners`.

>[!TIP]
>To keep it alive when you close the terminal, stop it and install it as a service,
>with `sudo ./svc.sh install` then `sudo ./svc.sh start`.

#### Send the image

From there let's add a second job into our workflow, here is the whole
`.github/workflows/ci.yml`:

```yaml
name: Node.js CI

on:
  push:

jobs:
  test:

    runs-on: ubuntu-latest

    steps:
    - uses: actions/checkout@v7
    - uses: actions/setup-node@v7
      with:
        node-version: 26
    - run: npm ci
    - run: npm test

  docker:

    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: self-hosted

    steps:
    - uses: actions/checkout@v7
    - run: docker build -t localhost:5000/sum-api .
    - run: docker push localhost:5000/sum-api
```

Let's decrypt this new job:

- `needs: test`, it only starts if the `test` job is green. A broken code
  never becomes an image.
- `if: github.ref == 'refs/heads/main'`, only on the `main` branch, the other
  branches are tested but not delivered.
- `runs-on: self-hosted`, this job is for our VM and not for a machine of GitHub.
- `localhost:5000/sum-api`, the name of the image: what is before the first `/` is
  the address of the registry. It's `localhost` because the job runs on the VM, and
  the registry is on the same VM.

Now push it:

```shell
git add .
git commit -m "add: docker job"
git push
```

#### Launch it from the VM

Into the `Actions` tab you will see the two jobs one after the other, and the
terminal of the runner says `Running job: docker`. When both are green: Go back on the VM and ask the registry again:

```shell
curl http://localhost:5000/v2/_catalog
```

```txt
{"repositories":["sum-api"]}
```

Our image is here, built and stored without us. So let's launch it, `docker run`
takes it from our registry like it does with Docker Hub:

```shell
docker run -d --name sum-api -p 8080:8080 localhost:5000/sum-api
curl "http://localhost:8080/sum?a=1&b=2"
```

```txt
{"result":3}
```

>[!TIP]
>After a new push, take the new version with `docker pull localhost:5000/sum-api`,
>remove the old container with `docker rm -f sum-api` and launch it again.

>[!NOTE]
>This part is optional
>
>You can also do it without any VM, with the machines and the registry of GitHub
>(`ghcr.io`). The job becomes:
>
>```yaml
>  docker:
>
>    needs: test
>    if: github.ref == 'refs/heads/main'
>    runs-on: ubuntu-latest
>
>    permissions:
>      contents: read
>      packages: write
>
>    steps:
>    - uses: actions/checkout@v7
>    - run: echo "${{ secrets.GITHUB_TOKEN }}" | docker login ghcr.io -u ${{ github.actor }} --password-stdin
>    - run: docker build -t ghcr.io/${GITHUB_REPOSITORY,,} .
>    - run: docker push ghcr.io/${GITHUB_REPOSITORY,,}
>```
>
>`secrets.GITHUB_TOKEN` is a password that GitHub creates for each job and removes at
>the end, and the `,,` is a special trick from bash to put the name in lowercase,
>Docker refuses the uppercase. The image is then into the `Packages` of your profile.

>[!WARNING]
>A workflow is a file that everybody can read, **NEVER** write a password or a token
>into it. They go into the secrets of the repository and we read them with
>`${{ secrets.NAME }}`.

When you are done, stop everything on the VM (`-v` also deletes the images of our
registry), stop the runner with `CTRL+C`, and remove it from `Settings` > `Actions` >
`Runners`:

```shell
docker rm -f sum-api
docker compose down -v
```
