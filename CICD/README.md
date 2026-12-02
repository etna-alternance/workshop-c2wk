# Cheat sheet for CI/CD

## GitHub Actions

### Preamble

CI/CD is the combined practices of continuous integration (CI) and continuous
delivery (CD).

Said more simply: each time someone pushes code, a machine that is not yours
takes the project, installs it and launches the tests (the CI), and if
everything is fine it builds what must be delivered (the CD). Nobody has to
think about it, and "it works on my machine" is not an answer anymore.

[GitHub Actions](https://docs.github.com/en/actions) is the tool of GitHub for
this, everything is described into a file that lives into the repository.

In this workshop we will create a small `Node.JS` API with one test, launch
this test on every push, break it to see what happens, and then build its
Docker image and send it to the registry of GitHub.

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
// sum.js
export const sum = (a, b) => {
    return a + b
}
```

And a `sum.test.js` file next to it, Node.JS has its own test runner so we
have nothing to install:

```js
// sum.test.js
import test from 'node:test'
import assert from 'node:assert'

import { sum } from './sum.js'

test('sum of 1 and 2 is 3', () => {
    assert.strictEqual(sum(1, 2), 3)
})
```

Then a `server.js` file that uses our function into a route:

```js
// server.js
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
✔ sum of 1 and 2 is 3 (1.695289ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
```

`node --test` launches every file ending with `.test.js`, here our only one,
and it passes.

#### Push it on GitHub

Create an empty repository on GitHub (without README), then push the project
into it, replace the url by yours:

```shell
echo "node_modules" > .gitignore
git init -b main
git add .
git commit -m "add: sum api"
git remote add origin git@github.com:<your-name>/<your-repo>.git
git push -u origin main
```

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
// sum.js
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
then on the `test` job to read what happened:

```txt
✖ sum of 1 and 2 is 3 (1.603175ms)
ℹ tests 1
ℹ suites 0
ℹ pass 0
ℹ fail 1

✖ failing tests:

test at sum.test.js:7:1
✖ sum of 1 and 2 is 3 (1.603175ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

  -1 !== 3
```

Everything is into the log: which test, which line, and what it received.
This is the whole point of the CI, the bug is caught on the push and everybody
can see it, instead of discovering it in production.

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

Then we add a second job into our workflow, here is the whole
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
    runs-on: ubuntu-latest

    permissions:
      contents: read
      packages: write

    steps:
    - uses: actions/checkout@v7
    - run: echo "${{ secrets.GITHUB_TOKEN }}" | docker login ghcr.io -u ${{ github.actor }} --password-stdin
    - run: docker build -t ghcr.io/${GITHUB_REPOSITORY,,} .
    - run: docker push ghcr.io/${GITHUB_REPOSITORY,,}
```

Let's decrypt this new job:

- `needs: test`, it only starts if the `test` job is green. A broken code
  never becomes an image.
- `if: github.ref == 'refs/heads/main'`, only on the `main` branch, the other
  branches are tested but not delivered.
- `permissions`, what the job is allowed to do on GitHub, here read the code
  and write packages (the images are packages).

And the steps are the 3 Docker commands that you already know, a login, a
build and a push, on `ghcr.io` which is the registry of GitHub.

```yaml
    - run: echo "${{ secrets.GITHUB_TOKEN }}" | docker login ghcr.io -u ${{ github.actor }} --password-stdin
```

`secrets.GITHUB_TOKEN` is a password that GitHub creates for each job and
removes at the end, and `github.actor` is the user who pushed. We never wrote
any password into the file, and it will never be shown into the logs.

>[!WARNING]
>This step is super important, a workflow is a file that everybody can read,
>**NEVER** write a password or a token into it. They go into the secrets of
>the repository and we read them with `${{ secrets.NAME }}`.

```yaml
    - run: docker build -t ghcr.io/${GITHUB_REPOSITORY,,} .
```

`GITHUB_REPOSITORY` contains `<your-name>/<your-repo>`, and the `,,` is a
special trick from bash to put it in lowercase. Without it, if there is an
uppercase into your name, Docker refuses to build:

```txt
ERROR: failed to build: invalid tag "ghcr.io/My-Name/My-Repo": repository name must be lowercase
```

Now push it:

```shell
git add .
git commit -m "add: docker job"
git push
```

Into the `Actions` tab you will see the two jobs one after the other, and when
both are green your image is into the `Packages` of your GitHub profile.

---
## GitLab CI

### Preamble

GitLab CI/CD is the part of GitLab that builds, tests and deploys the code on
every push, described into a `.gitlab-ci.yml` file at the top of the
repository.

It's the same idea as GitHub Actions with other words, and one real
difference: each job runs into a Docker container, so instead of installing
our tools on a machine we choose an image that already has them.

In this workshop we will take the same project and write the same pipeline
for GitLab, the test on every push and the Docker image on the main branch.

### Workshop

I'm using the previous part of this workshop, so the project and its
`Dockerfile` are already here. Create an empty project on GitLab (without
README) and push the code into it as a second remote:

```shell
git remote add gitlab git@gitlab.com:<your-name>/<your-repo>.git
git push -u gitlab main
```

GitLab also keeps starter files into its own repository, let's take the
Node.JS one:

```shell
curl -o .gitlab-ci.yml https://gitlab.com/gitlab-org/gitlab/-/raw/master/lib/gitlab/ci/templates/Nodejs.gitlab-ci.yml
```

Here is what you have into the file:

```yaml
# You can copy and paste this template into a new `.gitlab-ci.yml` file.
# You should not add this template to an existing `.gitlab-ci.yml` file by using the `include:` keyword.
#
# To contribute improvements to CI/CD templates, please follow the Development guide at:
# https://docs.gitlab.com/development/cicd/templates/
# This specific template is located at:
# https://gitlab.com/gitlab-org/gitlab/-/blob/master/lib/gitlab/ci/templates/Nodejs.gitlab-ci.yml

# Official framework image. Look for the different tagged releases at:
# https://hub.docker.com/r/library/node/tags/
image: node:latest

# Pick zero or more services to be used on all builds.
# Only needed when using a docker container to run your tests in.
# Check out: https://docs.gitlab.com/ee/ci/services/
services:
  - mysql:latest
  - redis:latest
  - postgres:latest

# This folder is cached between builds
# https://docs.gitlab.com/ee/ci/yaml/#cache
cache:
  paths:
    - node_modules/

test_async:
  script:
    - npm install
    - node ./specs/start.js ./specs/async.spec.js

test_db:
  script:
    - npm install
    - node ./specs/start.js ./specs/db-postgres.spec.js

deploy:
  stage: deploy
  script: echo "Define your deployment script!"
  environment: production
```

Way too much text, let's remove the comments, the databases, the cache, and
keep only one job with our own commands.

#### Define the test job

```yaml
image: node:26-alpine

test:
  script:
    - npm ci
    - npm test
```

Much more simple to read, and even shorter than on GitHub:

- `image`, the Docker image used by the jobs. Node.JS is already into it, so
  there is nothing to install.
- `test`, the name of our job, there is no `jobs` keyword, everything at the
  top level that is not a keyword is a job.
- `script`, the commands of the job.

There is no `on` and no checkout either, a GitLab pipeline is launched on
every push by default and the code is already into the container.

```shell
git add .
git commit -m "add: gitlab pipeline"
git push gitlab main
```

Open `Build` > `Pipelines` into the menu of your project, the pipeline is
running with our `test` job.

#### Build the image

Let's scrap the doc to find how to build an image into a pipeline:
- https://docs.gitlab.com/user/packages/container_registry/build_and_push_images/

Into the "Use GitLab CI/CD" part you can see:

>```yaml
>build:
>  image: docker:24.0.5-cli
>  stage: build
>  services:
>    - docker:24.0.5-dind
>  script:
>    - echo "$CI_REGISTRY_PASSWORD" | docker login $CI_REGISTRY -u $CI_REGISTRY_USER --password-stdin
>    - docker build -t $CI_REGISTRY/group/project/image:latest .
>    - docker push $CI_REGISTRY/group/project/image:latest
>```

We can easily see our 3 Docker commands again. From there let's add our own
job, here is the whole `.gitlab-ci.yml`:

```yaml
image: node:26-alpine

test:
  script:
    - npm ci
    - npm test

docker:
  stage: deploy
  image: docker:29-cli
  services:
    - docker:29-dind
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
  script:
    - echo "$CI_REGISTRY_PASSWORD" | docker login $CI_REGISTRY -u $CI_REGISTRY_USER --password-stdin
    - docker build -t $CI_REGISTRY_IMAGE .
    - docker push $CI_REGISTRY_IMAGE
```

- `stage: deploy`, a pipeline is cut into stages that run one after the other
  (`build`, `test` and `deploy` by default) and a stage only starts if the
  previous one is green. Our `test` job is into the `test` stage, so this is
  our `needs: test`.
- `image: docker:29-cli`, this job needs the `docker` command and not Node.JS,
  so it uses another image than the others.
- `services`, a container launched next to the job, here a Docker engine
  (`dind` means "Docker in Docker"), it's the one that really builds.
- `rules`, the condition to launch the job, here only on the main branch.

And all the `$CI_...` are variables that GitLab gives to every job:
`$CI_REGISTRY` is the address of the registry of GitLab, `$CI_REGISTRY_USER`
and `$CI_REGISTRY_PASSWORD` a temporary account for the job, and
`$CI_REGISTRY_IMAGE` the name of the image for our project. Same as before, no
password into the file.

Here is the quick showdown between both tools:

- `.github/workflows/ci.yml` -> `.gitlab-ci.yml`
- `runs-on` + `actions/setup-node` -> `image`
- `steps` + `run` -> `script`
- `needs` -> `stage`
- `if` -> `rules`
- `secrets.GITHUB_TOKEN` -> `$CI_REGISTRY_PASSWORD`

You can check the syntax of the file before pushing, into `Build` >
`Pipeline editor`, GitLab validates it while you write.

And if it's valid, just push it !

```shell
git add .
git commit -m "add: docker job"
git push gitlab main
```
