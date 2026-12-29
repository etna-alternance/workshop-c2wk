# Changelog

## 2026-12-29

- Every workshop was followed again from an empty folder, as a student would do,
  and the explanation of why each technology exists was reviewed.
- Wrong or too short explanations are fixed: `K8S` (Docker can relaunch a
  container too), `AXIOS+REDUX` (React has the `Context`), `MONGODB` (a
  `JOIN` is fast with an index), `REDIS`, `WEBSOCKETS`, `CORS`, `LOKI`, `2FA`...
  Most of them now also say when the technology is not worth it.
- `2FA`: calling `/2fa/enroll` again turned the second factor off, it now answers
  `409`. The backup codes are longer.
- `PRISMA`: Prisma 8 is out, the workshop explains why it stays on the 7.
- `MCP`: says where to take the given API.
- `JENKINS` and `OPENID-CONNECT`: the servers are only open to our own machine,
  not to the whole network.
- `HELM+ARGOCD`: new screenshots, the old ones showed a database that is not into
  the workshop anymore.
- `MONGODB+GRAPHQL` is split into `MONGODB` and `GRAPHQL`, and each one can be done
  alone. `MONGODB` puts the same shop into MongoDB and PostgreSQL, to see where
  each one is better and how to choose. `GRAPHQL` starts from the problems of a
  REST API, doesn't need a database anymore, and shows the N+1 problem.
- `SKILLS+AGENTS`: a small agent in Python with a fake model, so everybody can
  launch the skill and the subagent without an account.
- The applications load their own users (or products) when they start, so nobody
  has to fill the database again after each restart: `JWT`, `WEB-SECURITY`, `2FA`,
  `PRISMA`, `MICRO-SERVICES`, `MONGODB`, `AXIOS+REDUX` and `MCP`.
- `GITHUB-ACTIONS` and `GITLAB-CI`: the image goes into a registry and is built by a
  runner that we host ourselves on a VM, because the students can't reach a
  remote registry. `ghcr.io` and the GitLab registry are now an optional note.
- The databases and the admin interfaces of 12 other workshops are only open to
  our own machine too (`127.0.0.1`), their passwords are known by everybody.
- The workshops with containers end with the command to stop them, because many
  of them use the same ports. The root `README.md` says what to install first.

## 2026-12-28

- `ANSIBLE+VAGRANT` is split into `VAGRANT` and `ANSIBLE`. The Ansible workshop
  now starts by preparing the VMs (Git, Python, Node.JS, Docker and its
  post-installation steps), then installs k3s on 2 of them. It works on the
  Ubuntu 26.04 of the Vagrant workshop and on Debian 12, the system of the
  EtnaCloud VMs.
- `VAGRANT` has 2 new steps: connect to the VMs, then delete one and get it
  back.

## 2026-12-15

- The workshops are now grouped by category: `BACKEND`, `FRONTEND`,
  `QUALITY`, `SECURITY`, `CICD`, `INFRASTRUCTURE`, `OBSERVABILITY` and `AI`. The
  new root `README.md` is the map, with what to do before each workshop.
- Renamed, so the name says what is inside: `AUTH-PAGE` → `AXIOS+REDUX`,
  `SECURITY` → `WEB-SECURITY`, `DOCUMENTATION` → `API-DOCUMENTATION`,
  `CLEAN-FRONT` → `CLEAN-ARCHITECTURE`, `PROXY` → `REVERSE-PROXY`,
  `GRAPHQL+NOSQL` → `MONGODB+GRAPHQL`, `OAUTH2-OPENID` → `OPENID-CONNECT`,
  `VERCEL-GITHUB-PAGES` → `GITHUB-PAGES+VERCEL`, `GITHUB-CI` →
  `GITHUB-ACTIONS`, and the tests to `UNIT-TESTS`, `FRONT-UNIT-TESTS`,
  `E2E-TESTS`, `LOAD-TESTS`.
- `CODE-QUALITY` is split into `LINTERS` and `SONARQUBE`.
- Removed the empty `GIT` and `BENCHMARK` folders.
- Every workshop: the start commands are in one block, and the steps done by
  hand before using a tool are gone (MCP, MESSAGE-QUEUE, K8S, WEBSOCKETS,
  LOAD-TESTS, REVERSE-PROXY, E2E-TESTS).
