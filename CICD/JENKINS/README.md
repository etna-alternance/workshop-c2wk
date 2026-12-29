# Cheat sheet for Jenkins

## Jenkins

### Preamble

Jenkins is an open source automation server written in Java. It builds, tests
and deploys software: you describe the steps into a file called a `Jenkinsfile`,
and Jenkins runs them each time you ask it to (or each time someone pushes, here
we will simply click on a button).

It does the same job as GitHub Actions or GitLab CI, with one big difference:
Jenkins is not a service that someone lends you, it's a program that you run
on your own machine. So it sees what your machine sees.

Why would we run our own ? A hosted CI is the easiest, tho its machines live on
the internet, so they can't reach a database, a server or a deployment target
that only exists into your company network, and your code, your secrets and your
logs go through someone else's servers. With Jenkins the pipeline runs inside
your network, so it can reach all of it, and nobody gives you a quota of
minutes. The price: nobody maintains it for you, you install it, update it,
secure it and pay the machine, and it's a Java server with its own plugins and
its own `Groovy` syntax to learn.

In this workshop we will run Jenkins and a Git server
([Gitea](https://about.gitea.com/)) in Docker, take the small `Node.JS` API
of the GitHub Actions workshop, write a pipeline that installs it, tests it
and builds its Docker image, and finish with a simple case where Jenkins is
better than a hosted CI: a test that needs a machine that only exists on our
network.

### Workshop

#### Jenkins and Gitea in Docker

Jenkins is distributed as the
[`jenkins/jenkins`](https://hub.docker.com/r/jenkins/jenkins) image, we take
the LTS (long term support) one. The image has git but it has
neither the `docker` command nor the plugins for Docker, so we need two more
lines on top of it.

Here is how we will run Node.JS and Docker from Jenkins, the simplest way I
found: each stage of the pipeline can run into a container of our choice (the
"Docker Pipeline" plugin), and for this Jenkins talks to the Docker of our own
machine.

In an empty folder (whatever its name), let's create a `jenkins` folder for
this image and a `Dockerfile` into it:

```shell
mkdir jenkins
```

```dockerfile
# jenkins/Dockerfile
FROM jenkins/jenkins:2.580.3-lts-jdk21

# the docker command, to talk to the Docker of the host
COPY --from=docker:29-cli /usr/local/bin/docker /usr/local/bin/docker

# the only plugins we need: pipelines, git, and docker agents
RUN jenkins-plugin-cli --plugins workflow-aggregator git docker-workflow
```

The `docker` command is copied from the official `docker:29-cli` image, and
`jenkins-plugin-cli` is the tool of the image to install plugins (the same ones
you could click into the interface, but here they are written down).

Now the `compose.yml` with Jenkins and Gitea:

```yaml
# compose.yml
services:
  jenkins:
    build: ./jenkins
    user: root
    ports:
      - 127.0.0.1:8080:8080
    volumes:
      - jenkins_home:/var/jenkins_home
      - /var/run/docker.sock:/var/run/docker.sock

  gitea:
    image: gitea/gitea:1.27.3
    ports:
      - 127.0.0.1:3000:3000
    environment:
      GITEA__security__INSTALL_LOCK: true
    volumes:
      - gitea_data:/data

networks:
  default:
    name: jenkins-net

volumes:
  jenkins_home:
  gitea_data:
```

`/var/jenkins_home` is where Jenkins keeps everything (jobs, users, plugins),
so it goes into a named volume. `/var/run/docker.sock` is the door of the
Docker of our machine, mounted here so Jenkins can start containers, and
that's why we need `user: root`, because this door is only open for root.

`INSTALL_LOCK` tells Gitea to skip its installation page, and `networks` only
gives a fixed name (`jenkins-net`) to the network that compose creates for our
services, we will need it at the end.

>[!WARNING]
> **ONLY IN LOCAL STATE**, mounting the Docker socket gives root on the host
> to everybody who can write a pipeline. That's why the ports start with
> `127.0.0.1`: only your machine can open them, not the whole network.

>[!NOTE]
>If something already answers on your `8080` or `3000`, change the left number
>of the port (`127.0.0.1:8081:8080`) and use it into the browser.

```shell
docker compose up -d --build
```

Gitea has no user yet, let's create one with the command that is inside its
container, then a repository named `app` (it's public by default, so Jenkins
will not need any password to read it):

```shell
docker compose exec -u git gitea gitea admin user create --admin --username etna-admin --password etna-password --email etna-admin@etna.local --must-change-password=false
```

>[!NOTE]
>Gitea needs a few seconds to start, if it answers `no such table: user`, wait
>a bit and launch the command again. Same for the next one, if it prints `000`
>nobody answered yet.

```shell
curl -s -o /dev/null -w "%{http_code}\n" -u etna-admin:etna-password -X POST localhost:3000/api/v1/user/repos -H "Content-Type: application/json" -d '{"name":"app"}'
```

The answer is `201` (created), and you can open http://localhost:3000,
a tiny GitHub is waiting for you.

#### Unlock Jenkins

Open http://localhost:8080, Jenkins needs about 30 seconds to start, until then
you have a `Please wait while Jenkins is getting ready to work` page that
reloads itself. Then it asks for a password, Jenkins wrote it into its logs:

```shell
docker compose logs jenkins | grep -A2 "following password"
```

```txt
jenkins-1  | [LF]> Please use the following password to proceed to installation:
jenkins-1  | [LF]> 
jenkins-1  | [LF]> b62253c5629742559fa00e20028952f6
```

The password is the last line (yours is different), paste it into
`Administrator password` and click `Continue`. Jenkins now asks
which plugins to install, the ones we need are already into our image, so
click `Select plugins to install`, then `None` and `Install`:

![Select plugins to install](images/plugins.png)

Fill the `Create First Admin User` form with `etna-admin` and `etna-password`
(for the username, password, confirm password), whatever you want for the
full name and the email, and click `Save and Continue`. Click `Save and Finish`
on the `Instance Configuration` page (it's the url of Jenkins, we keep the
default one), and `Start using Jenkins`.

#### The project and its repository

I'm using the project of the GitHub Actions workshop, so here are its files
again. Let's create an `app` folder and set up its `Node.JS` project in one go:

```shell
mkdir app
cd app
npm init -y
npm pkg set type=module main=server.js scripts.test="node --test" scripts.start="node server.js"
npm i express
echo "node_modules" > .gitignore
```

`npm init -y` writes the `package.json`, `npm pkg set` fills it (`type=module`
lets us use `import`, and `scripts.test` is the test runner of Node.JS, so
`npm test` works), `npm i express` installs Express and the last line keeps
`node_modules` out of git. Now the 4 files of the app:

```js
// sum.js
export const sum = (a, b) => {
    return a + b
}
```

```js
// sum.test.js
import test from 'node:test'
import assert from 'node:assert'

import { sum } from './sum.js'

test('sum of 1 and 2 is 3', () => {
    assert.strictEqual(sum(1, 2), 3)
})
```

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

```dockerfile
# Dockerfile
FROM node:26-alpine

WORKDIR /app

COPY package.json .

RUN npm i

COPY server.js sum.js ./

EXPOSE 8080

CMD ["node", "server.js"]
```

Now let's push all of this into our Gitea, the password is into the url, it's
fine because it's a local one:

>[!NOTE]
>If `git commit` answers `Author identity unknown`, tell git who you are with
>`git config --global user.name "etna-admin"` and
>`git config --global user.email "etna-admin@etna.local"`, then commit again.

```shell
git init -b main
git add .
git commit -m "add: sum api"
git remote add origin http://etna-admin:etna-password@localhost:3000/etna-admin/app.git
git push -u origin main
```

#### The Jenkinsfile

The pipeline is written into a `Jenkinsfile` at the top of the repository.
This is the "declarative" syntax, so it always starts with `pipeline`:

```groovy
// Jenkinsfile
pipeline {
    agent any

    stages {
        stage('Node') {
            agent {
                docker {
                    image 'node:26-alpine'
                    reuseNode true
                }
            }

            stages {
                stage('Install') {
                    steps {
                        sh 'npm ci'
                    }
                }

                stage('Test') {
                    steps {
                        sh 'npm test'
                    }
                }
            }
        }

        stage('Build') {
            steps {
                sh 'docker build -t app:${BUILD_NUMBER} .'
            }
        }
    }
}
```

`agent any` is where the pipeline runs, here on Jenkins itself, which has our
`docker` command. `stages` is the list of what to do, in order, each `stage`
has a name that you will see into the interface, and `steps` with the commands
(`sh` is a shell command).

`Install` and `Test` are the same as into GitHub Actions, `npm ci` and
`npm test`. They need Node.JS, that Jenkins doesn't have, so they are into a
`Node` stage which has its own `agent`: a `docker` one, Jenkins starts a
`node:26-alpine` container, runs the commands inside and removes it.
`reuseNode true` means that the container works into the folder of Jenkins
(the code it has just taken from Git), and not into a new one.

`Build` is outside of the `Node` stage on purpose, because it needs the
`docker` command, and the Node container hasn't it. `${BUILD_NUMBER}` is a
variable of Jenkins, so each build gives a new tag (`app:1`, `app:2`...).

Push it:

```shell
git add .
git commit -m "add: jenkinsfile"
git push
```

#### Create the job

Jenkins doesn't know our repository yet. In the left menu click `New Item`,
and:

- write `app` into `Enter an item name`,
- click `Pipeline`, then `OK` (down of the page).

You land on the configuration, go down to the `Pipeline` part:

- `Definition`: `Pipeline script from SCM` (SCM is the version control, git),
- `SCM`: `Git`,
- `Repository URL`: `http://gitea:3000/etna-admin/app.git`,
- `Branch Specifier`: `*/main`.

![Pipeline configuration](images/pipeline-full.png)

The url is `gitea` and not `localhost` because it's Jenkins that reads it, and
for Jenkins `localhost` is its own container, tho it can reach the other
containers of the compose with their service name.

>[!WARNING]
>The `Branch Specifier` is `*/master` by default, and our branch is `main`.
>If you forget it, the build fails with:
>
>```txt
>hudson.plugins.git.GitException: Command "git fetch --tags --force --progress --prune -- origin +refs/heads/master:refs/remotes/origin/master" returned status code 128:
>stdout:
>stderr: fatal: couldn't find remote ref refs/heads/master
>...
>Finished: FAILURE
>```

Click `Save`, then `Build Now` into the left menu. A build appears into
`Builds`, click on its number then `Console Output`, it's the whole log of the
pipeline. Here is what we get for the 3 stages that matter:

```txt
[Pipeline] { (Install)
[Pipeline] sh
+ npm ci

added 65 packages, and audited 66 packages in 410ms
...
[Pipeline] { (Test)
[Pipeline] sh
+ npm test

> app@1.0.0 test
> node --test

✔ sum of 1 and 2 is 3 (0.727939ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
...
[Pipeline] { (Build)
[Pipeline] sh
+ docker build -t app:1 .
DEPRECATED: The legacy builder is deprecated and will be removed in a future release.
            Install the buildx component to build images with BuildKit:
...
Successfully tagged app:1
...
Finished: SUCCESS
```

Jenkins started the container (`docker run ... node:26-alpine`), ran our
`npm ci` and `npm test` inside, and the build ends with `Finished: SUCCESS`.
Our image is built too, tho the `legacy builder is deprecated` warning into the
log is only because the Jenkins image has no `buildx`, it builds the same. You
can check it:

```shell
docker images app:1
```

```txt
IMAGE   ID             DISK USAGE   CONTENT SIZE   EXTRA
app:1   10c87e98d811        270MB         65.9MB
```

#### Why Jenkins, sometimes

A hosted CI (GitHub Actions, GitLab CI on their runners) runs your jobs on
machines of GitHub or GitLab, somewhere on the internet. Those machines can
only reach what is on the internet. Jenkins is running on your side, so it
can reach what only you can reach.

>[!NOTE]
>GitHub and GitLab can do it too, you can install their runner on a machine
>of your network (a self-hosted runner), and the jobs run there. It's just
>that with Jenkins this is the way it works from the start.

Let's see it with a really simple example: a machine that exists only on our
local network, here an `nginx` that we call `intranet`, without any published
port. We start it on the network of our compose:

```shell
docker run -d --name intranet --network jenkins-net nginx:1.31-alpine
```

First, what a runner of the internet would see. It's a container that is not
on our network, so it's the same as the machine of GitHub (I can't run this
one on GitHub itself, it's the idea):

```shell
docker run --rm node:26-alpine wget -qO- http://intranet
```

```txt
wget: bad address 'intranet'
```

Nobody knows `intranet` outside of our network, so a test or a deploy that
needs it can't run there. Now let's give it to Jenkins, into the `app` folder
the `Jenkinsfile` gets a new `Intranet` stage, and the Node container joins
our network with `args`:

```groovy
// Jenkinsfile
pipeline {
    agent any

    stages {
        stage('Node') {
            agent {
                docker {
                    image 'node:26-alpine'
                    reuseNode true
                    args '--network jenkins-net'
                }
            }

            stages {
                stage('Install') {
                    steps {
                        sh 'npm ci'
                    }
                }

                stage('Test') {
                    steps {
                        sh 'npm test'
                    }
                }

                stage('Intranet') {
                    steps {
                        sh 'wget -qO- http://intranet | grep title'
                    }
                }
            }
        }

        stage('Build') {
            steps {
                sh 'docker build -t app:${BUILD_NUMBER} .'
            }
        }
    }
}
```

The `Intranet` stage is a `wget` of the machine, instead of it you can put
the tests of your API against a database that only lives into your network,
or the deployment on a server of your company. Let's push it:

```shell
git add .
git commit -m "add: intranet stage"
git push
```

`Build Now`, and into the `Console Output`:

```txt
[Pipeline] { (Intranet)
[Pipeline] sh
+ wget -qO- http://intranet
+ grep title
<title>Welcome to nginx!</title>
...
Finished: SUCCESS
```

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker rm -f intranet
>docker compose down -v
>```
