# C2WK workshops

Each workshop is a cheat sheet to do alone, from an empty folder, in a few
hours: the basics of one technology and why it is used, so you can go deeper by
yourself after.

Each folder has:

- a `README.md`, the workshop, step by step, with the real outputs;
- a `cheat_project/`, the files you should have at the end, if you are stuck;
- sometimes an `images/` folder with the screenshots.

A folder named `X+Y` has two parts, the second one builds on the first one.

## What you need

- the whole repository (`git clone`), not only one `README.md`: a few workshops
  start from a file that is given into their `cheat_project/`;
- Linux, macOS or WSL, a terminal and `git`;
- [Node.JS](https://nodejs.org/) `24` or more, for almost every workshop;
- [Docker](https://docs.docker.com/engine/install/) with Compose, for all the
  databases and the servers.

If a workshop needs something else (`uv`, VirtualBox, Ansible...), it says it. A
lot of them use the same ports (`8080`, `5432`, `3000`), so stop the containers
and the servers of one before starting the next one.

## Where to start

Most workshops stand alone. Some of them reuse the project or the notions of
another one, do that one first:

```mermaid
graph LR
  SQL --> PRISMA
  SQL --> MONGODB
  UNIT[UNIT-TESTS] --> FRONTUNIT[FRONT-UNIT-TESTS]
  UNIT --> E2E[E2E-TESTS]
  UNIT --> CLEAN[CLEAN-ARCHITECTURE]
  UNIT --> LINTERS --> SONARQUBE
  JWT --> TFA[2FA]
  JWT --> E2E
  CORS --> AXIOS[AXIOS+REDUX]
  PROXY[REVERSE-PROXY] --> HTTPS
  PROXY --> GRPC[GRPC+QUIC]
  VAGRANT --> ANSIBLE
  K8S --> HELM[HELM+ARGOCD]
  K8S --> CRONJOB
  K8S --> MICRO[MICRO-SERVICES]
  GHA[GITHUB-ACTIONS] --> JENKINS
```

## Backend

- [SQL](BACKEND/SQL/README.md): PostgreSQL in Docker and the basic SQL
  commands, with `psql` and DataGrip.
- [PRISMA](BACKEND/PRISMA/README.md): an ORM, a CRUD API on PostgreSQL without
  writing SQL, and the SQL it writes for us.
- [MONGODB](BACKEND/MONGODB/README.md): the same shop into a document database
  and into PostgreSQL, to know when to take MongoDB over SQL.
- [GRAPHQL](BACKEND/GRAPHQL/README.md): the 2 problems of REST, and an API where
  the client chooses what it receives.
- [REDIS](BACKEND/REDIS/README.md): a cache in front of a slow API.
- [S3](BACKEND/S3/README.md): store files with Garage and the AWS SDK, and
  share them with a link that expires.
- [WEBSOCKETS](BACKEND/WEBSOCKETS/README.md): a chat where the server talks
  first, compared to polling.
- [WEBHOOKS](BACKEND/WEBHOOKS/README.md): send the weather to another app when
  something happens, then to Google Chat.
- [GRPC+QUIC](BACKEND/GRPC+QUIC/README.md): a gRPC service against the same
  one in REST, then HTTP/1.1, 2 and 3 measured on a bad network.
- [MESSAGE-QUEUE](BACKEND/MESSAGE-QUEUE/README.md): Kafka between 3 services,
  and the messages read again after a crash.
- [MICRO-SERVICES](BACKEND/MICRO-SERVICES/README.md): a shop split into 3
  services with their own database, behind Traefik.
- [API-DOCUMENTATION](BACKEND/API-DOCUMENTATION/README.md): describe an API
  with OpenAPI and try it from Swagger UI.

## Frontend

- [AXIOS+REDUX](FRONTEND/AXIOS+REDUX/README.md): a React login page that calls
  its API with axios, then keeps the user with Redux.
- [CLEAN-ARCHITECTURE](FRONTEND/CLEAN-ARCHITECTURE/README.md): split a React
  todo list into layers, test its rules without a browser.
- [ACCESSIBILITY](FRONTEND/ACCESSIBILITY/README.md): audit a bad page with
  Lighthouse, use it with the keyboard only, and fix it.

## Quality

- [UNIT-TESTS](QUALITY/UNIT-TESTS/README.md): the test runner of Node.JS, a
  real bug found by a test, a fake payment and the coverage.
- [FRONT-UNIT-TESTS](QUALITY/FRONT-UNIT-TESTS/README.md): Vitest in a fake
  browser, a fake API, and a bug found by a test.
- [E2E-TESTS](QUALITY/E2E-TESTS/README.md): Playwright on a whole scenario,
  API, database and front, into Chromium and Firefox.
- [LOAD-TESTS](QUALITY/LOAD-TESTS/README.md): hundreds of virtual users with
  k6, and how to read p95 and p99.
- [LINTERS](QUALITY/LINTERS/README.md): ESLint, Stylelint and hadolint behind
  one `npm run lint`.
- [SONARQUBE](QUALITY/SONARQUBE/README.md): what a linter can't see, the
  coverage, the copied code and a quality gate.

## Security

- [CORS](SECURITY/CORS/README.md): why the browser blocks another origin, and
  the headers that unblock it.
- [JWT](SECURITY/JWT/README.md): why a simple cookie is not enough, and signed
  tokens.
- [2FA](SECURITY/2FA/README.md): a 6 digits code after the password, a QR
  code and backup codes.
- [OPENID-CONNECT](SECURITY/OPENID-CONNECT/README.md): log in with Keycloak,
  then with Google, without storing any password.
- [HTTPS](SECURITY/HTTPS/README.md): our own certificate authority, and what an
  attacker sees with and without TLS.
- [WEB-SECURITY](SECURITY/WEB-SECURITY/README.md): hack a login 3 times (SQL
  injection, stolen passwords, brute force) and fix it.
- [VAULT](SECURITY/VAULT/README.md): a database password that changes by itself
  every minute.

## CI/CD

- [GITHUB-ACTIONS](CICD/GITHUB-ACTIONS/README.md): the tests on every push,
  then the Docker image into our own registry, on a VM.
- [GITLAB-CI](CICD/GITLAB-CI/README.md): the same with GitLab, on gitlab.com or
  the one of your school.
- [JENKINS](CICD/JENKINS/README.md): a CI that we host ourselves, and what it
  can reach that a hosted one can't.
- [GITHUB-PAGES+VERCEL](CICD/GITHUB-PAGES+VERCEL/README.md): put a static site
  online for free.

## Infrastructure

- [VAGRANT](INFRASTRUCTURE/VAGRANT/README.md): create 2 VMs from a file, break
  them and get them back with one command.
- [ANSIBLE](INFRASTRUCTURE/ANSIBLE/README.md): install Git, Python, Node.JS and
  Docker into our VMs with one command, then a k3s cluster on 2 of them.
- [TERRAFORM](INFRASTRUCTURE/TERRAFORM/README.md): describe containers and
  buckets in files, apply, change and destroy them.
- [REVERSE-PROXY](INFRASTRUCTURE/REVERSE-PROXY/README.md): one Nginx in front
  of 2 services, by path, by URL, and in HTTPS.
- [K8S](INFRASTRUCTURE/K8S/README.md): a Kubernetes cluster in Docker that
  repairs our API when it crashes.
- [HELM+ARGOCD](INFRASTRUCTURE/HELM+ARGOCD/README.md): package our deployment
  with Helm, then let Argo CD follow a Git repository.
- [CRONJOB](INFRASTRUCTURE/CRONJOB/README.md): launch a script on a schedule
  with cron, then with a Kubernetes CronJob.

## Observability

- [PROMETHEUS+GRAFANA](OBSERVABILITY/PROMETHEUS+GRAFANA/README.md): the
  metrics of our API, and a dashboard.
- [LOKI](OBSERVABILITY/LOKI/README.md): the logs of all our containers in one
  place.

## AI

- [MCP](AI/MCP/README.md): turn an existing API into tools that an AI agent
  can use.
- [SKILLS+AGENTS](AI/SKILLS+AGENTS/README.md): what a skill is made of, write
  one, and what an agent does with it, without any AI account.
