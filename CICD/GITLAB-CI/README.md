# Cheat sheet for GitLab CI

## GitLab CI

### Preamble

CI/CD is the combined practices of continuous integration (CI) and continuous
delivery (CD).

Said more simply: each time someone pushes code, a machine that is not yours
takes the project, installs it and launches the tests (the CI), and if
everything is fine it builds what must be delivered (the CD). Nobody has to
think about it, and "it works on my machine" is not an answer anymore.

[GitLab CI/CD](https://docs.gitlab.com/ci/) is the tool of GitLab for this,
everything is described into a `.gitlab-ci.yml` file that lives at the top of
the repository. Each job runs into a Docker container, so instead of
installing our tools on a machine we choose an image that already has them.

In this workshop we will create a small `Node.JS` API with one test, launch
this test on every push, break it to see what happens, and then build its
Docker image and send it to the container registry of GitLab.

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

#### Push it on GitLab

Create an empty project on [GitLab](https://gitlab.com) (`Create blank
project`, and untick `Initialize repository with a README`), then push the
project into it, replace the url by yours:

```shell
echo "node_modules" > .gitignore
git init -b main
git add .
git commit -m "add: sum api"
git remote add origin git@gitlab.com:<your-name>/<your-repo>.git
git push -u origin main
```

The code is on GitLab, tho nothing happens yet, GitLab has no idea of what to
do with it.

#### Define the pipeline

GitLab reads the `.gitlab-ci.yml` file at the top of the repository. It keeps
starter files for each language into its own repository, so let's take the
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
keep only one job with our own commands:

```yaml
image: node:26-alpine

test:
  script:
    - npm ci
    - npm test
```

Much more simple to read, so here what stays:

- `image`, the Docker image used by the jobs. Node.JS is already into it, so
  there is nothing to install.
- `test`, the name of our job, there is no `jobs` keyword, everything at the
  top level that is not a keyword is a job.
- `script`, the commands of the job, in order, as into your terminal.

So our job takes the code of the repository (GitLab puts it into the
container for us), and with Node.JS 26 it installs the packages and launches
the tests. Exactly what you would do on a new machine. There is no condition
to write, a GitLab pipeline is launched on every push by default.

>[!NOTE]
>`npm ci` is the same as `npm i` but it installs exactly what is into the
>`package-lock.json`, so this file must be committed.

Now push it:

```shell
git add .
git commit -m "add: gitlab pipeline"
git push
```

Open `Build` > `Pipelines` into the menu of your project, the pipeline is
running, and after a few seconds it's green.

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

Go back into `Build` > `Pipelines`, this time it's red. Click on the pipeline
and then on the `test` job to read what happened:

```txt
✖ sum of 1 and 2 is 3 (1.36814ms)
ℹ tests 1
ℹ suites 0
ℹ pass 0
ℹ fail 1

✖ failing tests:

test at sum.test.js:6:1
✖ sum of 1 and 2 is 3 (1.36814ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

  -1 !== 3

ERROR: Job failed: exit code 1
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

Then let's scrap the doc to find how to build an image into a pipeline:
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

We can easily see our 3 Docker commands, a login, a build and a push. From
there let's add our own job into the pipeline, here is the whole
`.gitlab-ci.yml`:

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

Let's decrypt this new job:

- `stage: deploy`, a pipeline is cut into stages that run one after the other
  (`build`, `test` and `deploy` by default) and a stage only starts if the
  previous one is green. Our `test` job is into the `test` stage, so a broken
  code never becomes an image.
- `image: docker:29-cli`, this job needs the `docker` command and not Node.JS,
  so it uses another image than the others.
- `services`, a container launched next to the job, here a Docker engine
  (`dind` means "Docker in Docker"), it's the one that really builds.
- `rules`, the condition to launch the job, here only on the main branch, the
  other branches are tested but not delivered.

```yaml
    - echo "$CI_REGISTRY_PASSWORD" | docker login $CI_REGISTRY -u $CI_REGISTRY_USER --password-stdin
```

All the `$CI_...` are variables that GitLab gives to every job:
`$CI_REGISTRY` is the address of the container registry of GitLab,
`$CI_REGISTRY_USER` and `$CI_REGISTRY_PASSWORD` a temporary account for the
job, and `$CI_REGISTRY_IMAGE` (used into the build and the push) is the name
of the image for our project. We never wrote any password into the file, and
it will never be shown into the logs.

>[!WARNING]
>This step is super important, a pipeline is a file that everybody can read,
>**NEVER** write a password or a token into it. They go into `Settings` >
>`CI/CD` > `Variables` of the project and we read them with `$NAME`.

You can check the syntax of the file before pushing, into `Build` >
`Pipeline editor`, GitLab validates it while you write.

And if it's valid, just push it !

```shell
git add .
git commit -m "add: docker job"
git push
```

Into `Build` > `Pipelines` you will see the two jobs one after the other, and
when both are green your image is into `Deploy` > `Container registry` of
your project.
