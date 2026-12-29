# Cheat sheet for GitLab CI

## GitLab CI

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

[GitLab CI/CD](https://docs.gitlab.com/ci/) is the tool of GitLab for this,
everything is described into a `.gitlab-ci.yml` file that lives at the top of
the repository. Each job runs into a Docker container, so instead of
installing our tools on a machine we choose an image that already has them.

In this workshop we will create a small `Node.JS` API with one test, launch
this test on every push, break it to see what happens, then host our own registry
and our own runner on a VM, to build the Docker image of the API, store it and
launch it.

### Workshop

Initialize the Node.JS project and install [Express](https://expressjs.com/):

```shell
npm init -y
npm pkg set type=module
npm pkg set scripts.test="node --test"
npm i express
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` lets us
use `import`, and `npm pkg set scripts.test` replaces the `test` script that
only prints an error by the test runner of Node.JS. Then `npm i express`
installs Express.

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

Now we can launch the tests:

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

Create an empty private project on [GitLab](https://gitlab.com), or on the GitLab of
your school if it has one (`Create blank project`, and untick `Initialize
repository with a README`), then push the project into it, replace the url by yours:

```shell
echo "node_modules" > .gitignore
git init -b main
git add .
git commit -m "add: sum api"
git remote add origin git@gitlab.com:<your-name>/<your-repo>.git
git push -u origin main
```

>[!NOTE]
>The url starting with `git@` needs an SSH key on your GitLab account. If you
>don't have one (`Permission denied (publickey)`), follow
>[this page](https://docs.gitlab.com/user/ssh/).
>
>And if `git commit` answers `Author identity unknown`, tell git who you are
>with `git config --global user.name "<your-name>"` and
>`git config --global user.email "<your-email>"`, then commit again.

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

>[!WARNING]
>If the pipeline fails right away with `Identity verification is required in
>order to run CI jobs`, GitLab wants to know who you are before lending you a
>machine: an email for everybody, a phone number for some accounts, and
>sometimes a bank card. If you don't want to give it, use your own machine: do
>"Our own registry" and "Our own runner" below right now, tick `Run untagged jobs`
>when you create the runner, and it will take this job too.
>
>See more here: https://docs.gitlab.com/ci/debugging/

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

test at sum.test.js:7:1
✖ sum of 1 and 2 is 3 (1.36814ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

  -1 !== 3

ERROR: Job failed: exit code 1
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

  runner:
    image: gitlab/gitlab-runner:v19.6.2
    restart: always
    volumes:
      - runner-config:/etc/gitlab-runner
      - /var/run/docker.sock:/var/run/docker.sock

volumes:
  registry-data:
  runner-config:
```

- `registry-data`, a named volume, so the images survive if we remove the
  container.
- `127.0.0.1:5000`, only the VM itself can open it. Our registry has no password
  and no HTTPS, so **NEVER** open it to the network like this. And we don't need
  to: the machine that builds and the machine that launches are the same one.
- `runner`, we will use it just after. The `docker.sock` line gives it the Docker
  of the VM.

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
called the runners, and until now we used the ones that GitLab lends us. They
can't reach our VM, and those of a school or a company often refuse to build
images. So let's use our own one, it's already launched next to the registry.

The interesting part is that nobody has to reach the VM from outside: it's the
runner that calls GitLab every few seconds and asks "do you have a job for me ?".

GitLab must know it first. Into your project open `Settings` > `CI/CD`, the
`Runners` section, and click on `Create project runner`. Put `vm` into the `Tags`,
then `Create runner`. The next page shows a token that starts with `glrt-`, it's
visible only for a short time, so take it and on the VM:

```shell
docker compose exec runner gitlab-runner register --non-interactive \
  --url https://gitlab.com \
  --token <your token> \
  --executor docker \
  --docker-image docker:29-cli \
  --docker-volumes /var/run/docker.sock:/var/run/docker.sock
```

- `--url`, the address of your GitLab, change it if you use the one of your
  school.
- `--executor docker`, each job runs into its own container, and `--docker-image`
  is the image used if a job doesn't choose one.
- `--docker-volumes`, gives the Docker of the VM to the jobs, so a `docker build`
  into a job is done by the VM.

You can check if GitLab knows it:

```shell
docker compose exec runner gitlab-runner verify
```

```txt
Verifying runner... is valid
```

>[!WARNING]
>Whoever can push into the project can now launch commands on your VM, and with the
>Docker socket it's the same as being `root` on it. **ONLY** for a private project
>with people that you trust, and on a VM that you can throw away.

#### Send the image

From there let's add a second job into our pipeline, here is the whole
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
  tags:
    - vm
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
  script:
    - docker build -t localhost:5000/sum-api .
    - docker push localhost:5000/sum-api
```

Let's decrypt this new job:

- `stage: deploy`, a pipeline is cut into stages that run one after the other
  (`build`, `test` and `deploy` by default) and a stage only starts if the
  previous one is green. Our `test` job is into the `test` stage, so a broken
  code never becomes an image.
- `image: docker:29-cli`, this job needs the `docker` command and not Node.JS,
  so it uses another image than the others.
- `tags`, which runner can take the job, here only the one with the tag `vm`, ours.
- `rules`, the condition to launch the job, here only on the main branch, the
  other branches are tested but not delivered.

And `localhost:5000/sum-api` is the name of the image: what is before the first
`/` is the address of the registry. It's `localhost` because it's the Docker of the
VM that builds and pushes, and the registry is on the same VM.

You can check the syntax of the file before pushing, into `Build` >
`Pipeline editor`, GitLab validates it while you write.

And if it's valid, just push it !

```shell
git add .
git commit -m "add: docker job"
git push
```

#### Launch it from the VM

Into `Build` > `Pipelines` you will see the two jobs one after the other.
When both are green, the log of the `docker` job shows our image leaving. Go back on the VM and ask the registry again:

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
>On [gitlab.com](https://gitlab.com) you can also do it without any VM, with the
>registry and the runners of GitLab. The job becomes:
>
>```yaml
>docker:
>  stage: deploy
>  image: docker:29-cli
>  services:
>    - docker:29-dind
>  rules:
>    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
>  script:
>    - echo "$CI_REGISTRY_PASSWORD" | docker login $CI_REGISTRY -u $CI_REGISTRY_USER --password-stdin
>    - docker build -t $CI_REGISTRY_IMAGE .
>    - docker push $CI_REGISTRY_IMAGE
>```
>
>The `$CI_...` are variables that GitLab gives to every job, here a temporary
>account for its registry, and `docker:29-dind` is a Docker engine launched next to
>the job. The image is then into `Deploy` > `Container registry`.

>[!WARNING]
>A pipeline is a file that everybody can read, **NEVER** write a password or a
>token into it. They go into `Settings` > `CI/CD` > `Variables` of the project and
>we read them with `$NAME`.

When you are done, stop everything on the VM (`-v` also deletes the images of our
registry), and remove the runner from `Settings` > `CI/CD` > `Runners`:

```shell
docker rm -f sum-api
docker compose down -v
```
