# Cheat sheet for Helm & Argo CD

## Helm

### Preamble

Helm is the package manager of Kubernetes. A Kubernetes application is a pile
of YAML files (a deployment, a service, a secret...), and Helm packs them into
a chart: the files become templates, the values that change (the image, the
number of copies, a password) go into one `values.yaml`, and each install,
upgrade or rollback is saved as a numbered revision of a release.

Without it, to deploy the same application in two places you copy the YAML
files and edit them by hand, and after a bad deploy you have to remember what
was there before. With a chart, one set of templates is reused with other
values, and going back is one command. It's also how the others share their
applications: a database or a Grafana is installed into your cluster with one
`helm install`, without writing their YAML. The price is that the templates are
YAML mixed with `{{ }}`, a bit harder to read than a plain file: for one
application deployed at one place, `kubectl apply` is enough.

In this workshop we will take the cluster of the K8S workshop (a
[k3s](https://k3s.io) server and an agent into Docker) and deploy a little
`Node.JS` API into it, with one chart that we will install, upgrade, and roll
back.

### Workshop

We need a cluster, so I'm using the previous workshop (K8S), with 3 new
things: the `kubeconfig` file is written into our folder (the `helm` command
will need it), and a Git server named [Gitea](https://about.gitea.com/) that
we will only use into the second part of this workshop. Let's write the
`compose.yml`:

```yaml
services:
  server:
    image: rancher/k3s:v1.37.2-k3s1
    command: server
    hostname: server
    privileged: true
    tmpfs:
      - /run
      - /var/run
    environment:
      K3S_TOKEN: etna-token
      K3S_KUBECONFIG_OUTPUT: /k8s/kubeconfig.yaml
      K3S_KUBECONFIG_MODE: "666"
    volumes:
      - ./k8s:/k8s
    ports:
      - "127.0.0.1:6443:6443"
      - "127.0.0.1:3000:3000"
      - "8080:30080"
      - "127.0.0.1:8081:30081"

  agent:
    image: rancher/k3s:v1.37.2-k3s1
    hostname: agent
    privileged: true
    tmpfs:
      - /run
      - /var/run
    environment:
      K3S_URL: https://server:6443
      K3S_TOKEN: etna-token

  gitea:
    image: gitea/gitea:28.1.0
    network_mode: "service:server"
    environment:
      GITEA__security__INSTALL_LOCK: "true"
    volumes:
      - gitea-data:/data

volumes:
  gitea-data:
```

`K3S_KUBECONFIG_OUTPUT` is the file that tells a client where the cluster is
and how to connect, we write it into `./k8s`, and `6443` is the API port in it.
`8080:30080` is our API (like in the K8S workshop), `3000` the Gitea and
`8081:30081` the Argo CD of the second part. The ports that manage something
start with `127.0.0.1`, so only our machine can open them. With `network_mode:
"service:server"`, Gitea lives into the network of the server, so the cluster
will find it at `http://server:3000`.

>[!WARNING]
>A privileged container and passwords written in clear, **ONLY IN LOCAL STATE**.

Now you can launch your cluster !

```shell
mkdir k8s
docker compose up -d
```

Same alias as the K8S workshop to talk to the cluster:

```shell
alias kubectl="docker compose exec -T server kubectl"
```

```shell
kubectl get nodes
```

```txt
NAME     STATUS   ROLES           AGE   VERSION
agent    Ready    <none>          21s   v1.37.2+k3s1
server   Ready    control-plane   27s   v1.37.2+k3s1
```

#### Install Helm

Let's look into the
[Helm installation page](https://helm.sh/docs/intro/install/), there are a lot
of ways to install it (a package manager, a binary...), but the page gives a
script:

> Helm now has an installer script that will automatically grab the latest
> version of Helm and install it locally.
>
> ```
> curl -fsSL -o get_helm.sh https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-4
> chmod 700 get_helm.sh
> ./get_helm.sh
> ```
>
> https://helm.sh/docs/intro/install/#from-script

Helm talks to the cluster like `kubectl` does, so we give it the `kubeconfig`
file that k3s wrote:

```shell
export KUBECONFIG=$PWD/k8s/kubeconfig.yaml
helm version --short
```

```txt
v4.3.3+gcd79a89
```

#### Define the API

The API of this workshop is the smallest we can do: one route that answers a
greeting and the name of the pod that answered. Let's initialize the Node.JS
project into an `api` folder, and install [Express](https://expressjs.com/):

```shell
mkdir api
cd api
npm init -y
npm pkg set type=module
npm i express
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` lets us use
`import`, and `npm i express` installs the web framework.

Let's create `server.js`:

```js
// server.js
import express from 'express'
import os from 'os'

const app = express()
const port = process.env.PORT || 8080

app.get('/', (req, res) => {
    return res.status(200).json({ message: process.env.GREETING || 'hello from the tasks api', pod: os.hostname() })
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

The greeting comes from the environment, so we will be able to change it
later without touching the code, and `os.hostname()` is the name of the pod,
so we can see which copy answered.

Then the `Dockerfile`, the same shape as the one of the K8S workshop:

```dockerfile
FROM node:26-alpine

WORKDIR /app

COPY package.json .

RUN npm i

COPY server.js .

EXPOSE 8080

CMD ["node", "server.js"]
```

Build the image with a version, and give it to our two nodes like we did in
the K8S workshop (their store of images is not the Docker one):

```shell
docker build -t tasks:v1 .
cd ..
docker save tasks:v1 | docker compose exec -T server ctr images import -
docker save tasks:v1 | docker compose exec -T agent ctr images import -
```

#### Create the chart

Helm gives a scaffold, as always let's start from it, into the root of the
project:

```shell
helm create tasks
```

A dozen of files (`ingress.yaml`, `hpa.yaml`, `serviceaccount.yaml`...), and a
`values.yaml` of `161` lines, but keep your calm, it's a chart for a web server
that can do everything (ingress, autoscaling, service account...) and we need
nothing of it.

Way too much text, let's keep only what is the heart of a chart: the
`Chart.yaml` (the identity card of the chart), the `values.yaml` and the
`templates` folder, and we remove everything else, the templates included, we
will write ours:

```shell
rm -r tasks/charts tasks/.helmignore tasks/templates tasks/values.yaml tasks/Chart.yaml
mkdir tasks/templates
```

The new `tasks/Chart.yaml`:

```yaml
# tasks/Chart.yaml
apiVersion: v2
name: tasks
description: A little API that says hello
type: application
version: 0.1.0
appVersion: "1.0.0"
```

`version` is the version of the chart itself, and `appVersion` the version of
the application that it deploys, they are two different things.

Now the `values.yaml`, the few things that we want to change without touching
a template: the image, the number of copies and the greeting of the API:

```yaml
# tasks/values.yaml
replicaCount: 2

image:
  repository: tasks
  tag: v1

greeting: hello from the tasks api
```

Now the templates, they are normal Kubernetes files (see the K8S workshop) but
with `{{ }}` holes that Helm fills with the values.

The API deployment:

```yaml
# tasks/templates/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}-api
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      app: {{ .Release.Name }}-api
  template:
    metadata:
      labels:
        app: {{ .Release.Name }}-api
    spec:
      containers:
        - name: api
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          ports:
            - containerPort: 8080
          env:
            - name: GREETING
              value: {{ .Values.greeting | quote }}
          readinessProbe:
            httpGet:
              path: /
              port: 8080
```

`{{ .Values.replicaCount }}` reads the `replicaCount` key of the `values.yaml`.
`{{ .Release.Name }}` is the name that we give to the release at the install,
so the same chart can be installed twice with different names. And `| quote`
puts the value between quotes, so YAML never reads a text as something else.

The `readinessProbe` asks `GET /` to the pod, and a pod that doesn't answer
doesn't receive requests (and we will see that it stops a bad upgrade). And the
service, the same `NodePort` as the K8S workshop:

```yaml
# tasks/templates/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: {{ .Release.Name }}-api
spec:
  type: NodePort
  ports:
    - port: 8080
      targetPort: 8080
      nodePort: 30080
  selector:
    app: {{ .Release.Name }}-api
```

#### Install the chart

Before the launch, the cheap checks. `helm lint` reads the chart and complains
if something is wrong, and `helm template` prints the YAML that Helm would send
to the cluster, without sending anything:

```shell
helm lint tasks
helm template tasks tasks | head -10
```

```txt
==> Linting tasks
[INFO] Chart.yaml: icon is recommended

1 chart(s) linted, 0 chart(s) failed
---
# Source: tasks/templates/service.yaml
# tasks/templates/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: tasks-api
spec:
  type: NodePort
  ports:
```

The `{{ }}` are gone, replaced by our values (the first comment is added by
Helm, the second one is the first line of our file). The first `tasks` is the
name of the release, the second one the folder of the chart. Now install it !

```shell
helm install tasks ./tasks
```

```txt
NAME: tasks
LAST DEPLOYED: Sat Dec 12 23:39:30 2026
NAMESPACE: default
STATUS: deployed
REVISION: 1
DESCRIPTION: Install complete
TEST SUITE: None
```

Two API pods are starting (`replicaCount: 2`), let's wait for them and call the
API:

```shell
kubectl rollout status deployment tasks-api
curl http://localhost:8080
```

```txt
{"message":"hello from the tasks api","pod":"tasks-api-786f7774d-sts8x"}
```

#### Upgrade the release

Now we want 4 copies of the API and another greeting. We don't touch a file,
we override the values of the `values.yaml` with `--set`:

```shell
helm upgrade tasks ./tasks --set replicaCount=4 --set greeting="hello from the revision 2"
sleep 20
curl http://localhost:8080
```

```txt
Release "tasks" has been upgraded. Happy Helming!
NAME: tasks
LAST DEPLOYED: Mon Dec 14 11:12:42 2026
NAMESPACE: default
STATUS: deployed
REVISION: 2
DESCRIPTION: Upgrade complete
TEST SUITE: None
{"message":"hello from the revision 2","pod":"tasks-api-78776bc767-g6j4t"}
```

The old pods are replaced one by one: a new pod must be ready (our
`readinessProbe`) before an old one is stopped, that's the default behavior of
a deployment. You can see the `4` pods with `kubectl get pods` (the old ones can
stay `Terminating` for a few seconds).

#### History and rollback

Let's break something, we ask for an image version that doesn't exist:

```shell
helm upgrade tasks ./tasks --set image.tag=v2
```

Helm is happy (`STATUS: deployed`, `REVISION: 3`), it sent what we asked. Wait
a little and look at the pods:

```shell
sleep 45
kubectl get pods
```

```txt
NAME                         READY   STATUS             RESTARTS   AGE
tasks-api-6cc456b79-nbq62    0/1     ImagePullBackOff   0          46s
tasks-api-78776bc767-gpw2v   1/1     Running            0          65s
tasks-api-78776bc767-rl5w9   1/1     Running            0          65s
```

The new pod can't pull `tasks:v2` (the status goes from `ErrImagePull` to
`ImagePullBackOff` and back), and as it's never ready the old ones that are
left keep answering, nobody notices. The `--set` of the previous upgrade is not
kept, so we are back to `2` copies. Still, it's a bad revision (the `3`), so
let's go back to the `2`, and look at the history that Helm keeps of every
revision:

```shell
helm rollback tasks 2
helm history tasks
curl http://localhost:8080
```

```txt
Rollback was a success! Happy Helming!
REVISION	UPDATED                 	STATUS    	CHART      	APP VERSION	DESCRIPTION     
1       	Sat Dec 12 23:39:30 2026	superseded	tasks-0.1.0	1.0.0      	Install complete
2       	Sat Dec 12 23:40:02 2026	superseded	tasks-0.1.0	1.0.0      	Upgrade complete
3       	Sat Dec 12 23:40:27 2026	superseded	tasks-0.1.0	1.0.0      	Upgrade complete
4       	Sat Dec 12 23:40:42 2026	deployed  	tasks-0.1.0	1.0.0      	Rollback to 2   
{"message":"hello from the revision 2","pod":"tasks-api-78776bc767-w9xqj"}
```

A rollback is not going back in time, it's a new revision (`4`) that is a copy
of the revision `2`, so the history is never lost. And the greeting is the one
of the revision `2`.

To finish this part let's remove the release (`release "tasks" uninstalled`):

```shell
helm uninstall tasks
```

---
## Argo CD

### Preamble

Helm gives us a chart, but who runs `helm upgrade`, and from which machine ?
Without a rule, it's somebody's laptop, nobody knows what is really running in
the cluster, and a change made by hand there stays unseen. With the GitOps way,
the Git repository is the source of truth, and a tool running into the cluster
compares all the time what is into Git with what is into the cluster, shows the
difference, and fixes it if we ask for it.
[Argo CD](https://argo-cd.readthedocs.io/) is this tool. The price is one more
application to run into the cluster, and every change must now go through Git,
even an urgent one.

In this workshop we will install Argo CD into our cluster, push the chart of
the previous part to our own Git server (Gitea), describe our deployment as an
Argo CD `Application`, and then play with it from a file and from its web
interface: sync, push a change, diff, auto-sync, self-heal, prune, history and
rollback.

### Workshop

I'm using the previous part of this workshop: the cluster is running, `kubectl`
and `helm` work, and the `tasks` chart is into the folder `tasks`.

#### Install Argo CD

Let's look into the
[Getting Started page](https://argo-cd.readthedocs.io/en/stable/getting_started/),
the installation is two commands:

> ```
> kubectl create namespace argocd
> kubectl apply -n argocd --server-side --force-conflicts -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
> ```
>
> https://argo-cd.readthedocs.io/en/stable/getting_started/#1-install-argo-cd

The `stable` in the URL is a moving version, so we pin the one that we tested,
`v3.6.4`. A namespace is a folder of the cluster, to keep Argo CD apart from
our stuff.

```shell
kubectl create namespace argocd
kubectl apply -n argocd --server-side --force-conflicts -f https://raw.githubusercontent.com/argoproj/argo-cd/v3.6.4/manifests/install.yaml
```

The `kubectl` of the alias runs into the server container, which has access to
internet, so it can download the file. It takes around `60` seconds for
everything to start:

```shell
kubectl -n argocd get pods
```

Wait until they are all `Running`. The two pods that matter for us are the
`application-controller` (it compares Git and the cluster, and applies) and the
`repo-server` (it reads the Git repositories and renders the charts).

#### Open the web interface

The doc proposes a `LoadBalancer` or a `kubectl port-forward`, but our
`kubectl` runs into a container, so let's use a `NodePort` like for our API
(`30081` is linked to `8081` into our `compose.yml`). Also, Argo CD talks
`https` with a self-signed certificate by default, so we say to the server to
talk `http` (here, **ONLY IN LOCAL STATE**):

```shell
kubectl -n argocd patch configmap argocd-cmd-params-cm -p '{"data":{"server.insecure":"true"}}'
kubectl -n argocd rollout restart deployment argocd-server
kubectl -n argocd rollout status deployment argocd-server
kubectl -n argocd patch svc argocd-server -p '{"spec":{"type":"NodePort","ports":[{"name":"http","port":80,"targetPort":8080,"nodePort":30081}]}}'
```

The user is `admin` and the password is generated at the installation, into a
secret:

```shell
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}" | base64 -d
```

```txt
FI2arFCHagMTHDWV
```

Open [http://localhost:8081](http://localhost:8081) and log in with `admin` and
this password (yours is different).

![The Argo CD applications page, empty before our first application](images/01-apps.png)

#### The Git server

Argo CD reads Git, so our chart must be into a Git repository. Our Gitea is
already running (it's into the `compose.yml`), but it's empty. Let's create
the user, and an empty repository named `tasks`, with its API:

```shell
docker compose exec -T -u git gitea gitea admin user create --admin --username etna-admin --password etna-password --email etna@etna.local --must-change-password=false
curl -u etna-admin:etna-password -H "content-type: application/json" -d '{"name":"tasks","default_branch":"main"}' http://localhost:3000/api/v1/user/repos
```

You can look at [http://localhost:3000](http://localhost:3000) and log in with
`etna-admin` and `etna-password`. Now let's make our chart folder a Git
repository, and push it:

```shell
cd tasks
git init -b main
git config user.name etna-admin
git config user.email etna@etna.local
git add .
git commit -m "first version of the chart"
git remote add origin http://etna-admin:etna-password@localhost:3000/etna-admin/tasks.git
git push -u origin main
cd ..
```

>[!NOTE]
>We push to `localhost:3000` from our machine, tho Argo CD reads the same
>repository from the inside of the cluster at `http://server:3000`.

#### Define the application

An Argo CD `Application` is a Kubernetes object like any other, so we can
write it into a file. It says "take this folder of this Git repository, and
make it live into this namespace of this cluster". Let's create
`k8s/application.yml`:

```yaml
# k8s/application.yml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: tasks
  namespace: argocd
spec:
  project: default
  source:
    repoURL: http://server:3000/etna-admin/tasks.git
    targetRevision: main
    path: .
  destination:
    server: https://kubernetes.default.svc
    namespace: default
```

`name: tasks` is the name of the application, Argo CD gives it to Helm as the
release name too, so our `{{ .Release.Name }}` is still `tasks`. `repoURL`,
`targetRevision` and `path` are the repository, the branch, and the folder of
the chart into it (here the root, `.`). In `destination`,
`https://kubernetes.default.svc` is the cluster where Argo CD runs itself, and
`namespace` the one where we deploy.

Argo CD finds by itself that the folder is a Helm chart, because of the
`Chart.yaml`. The folder `k8s` is shared with the server container, so we give
the file with the path of the container:

```shell
kubectl apply -f /k8s/application.yml
```

#### First sync

Refresh the page of the web interface.

![The tasks application is Missing and OutOfSync](images/02-app.png)

The card `tasks` is `Missing` (nothing exists into the cluster) and
`OutOfSync` (it's different from Git). Click on the card to open the
application, you see the resources that Argo CD found by rendering the chart.
It says `Auto sync is not enabled`, so nothing happens until we ask, click on
`SYNC` at the top, then on `SYNCHRONIZE`:

![The synchronize panel](images/03-sync-panel.png)

After around `30` seconds the application is `Healthy` and `Synced`, the tree
shows all the resources, with the pods at the end of the branches.

![The application is Healthy and Synced](images/04-synced.png)

#### Push a change

The GitOps way: to change the deployment we don't touch the cluster, we change
Git. Let's put 3 replicas into the `tasks/values.yaml` (`replicaCount: 3`, the
first line), and commit it:

```shell
cd tasks
sed -i "s/replicaCount: 2/replicaCount: 3/" values.yaml
git commit -am "3 replicas"
git push
cd ..
```

Argo CD reads Git every `3` minutes, we don't want to wait so let's ask it to
read right now, with the `REFRESH` button of the application:

![The application is OutOfSync from the new commit](images/05-outofsync.png)

The application is `OutOfSync` from the new commit (the `Comment` is our commit
message), and the cluster has not changed yet. Let's see what is different, with
the `DIFF` button at the top, then tick `Compact diff` to have only the lines
that change:

![The diff view, replicas 2 against 3](images/06-diff.png)

The left side is the cluster, the right side is Git. Only one line, we can
trust it, so let's synchronize, with the `SYNC` button like before, and the
tree shows `3` pods.

#### Auto-sync

Click on `SYNC` after each push is boring, let's ask Argo CD to do it. It's a
field of the `Application`, so back to our file, we add a `syncPolicy` at the
end of `k8s/application.yml`, at the level of `source` and `destination`:

```yaml
  syncPolicy:
    automated: {}
```

```shell
kubectl apply -f /k8s/application.yml
```

Let's push a new change, `replicaCount: 4` into `tasks/values.yaml`, and this
time we don't click, Argo CD does the sync by itself. The `REFRESH` button is
an annotation on the application, so it exists as a command too, that we use
here to not wait up to `3` minutes for the read of Git:

```shell
cd tasks
sed -i "s/replicaCount: 3/replicaCount: 4/" values.yaml
git commit -am "4 replicas"
git push
cd ..
kubectl -n argocd annotate application tasks argocd.argoproj.io/refresh=hard --overwrite
sleep 15
kubectl get deploy tasks-api
```

```txt
NAME        READY   UP-TO-DATE   AVAILABLE   AGE
tasks-api   4/4     4            4           71s
```

#### Self-heal

Auto-sync follows Git. But what if somebody changes the cluster by hand ?
Let's be this somebody, we scale the deployment:

```shell
kubectl scale deployment tasks-api --replicas=1
sleep 20
kubectl get deploy tasks-api
kubectl -n argocd get app
```

```txt
deployment.apps/tasks-api scaled
NAME        READY   UP-TO-DATE   AVAILABLE   AGE
tasks-api   1/1     1            1           91s
NAME    SYNC STATUS   HEALTH STATUS
tasks   OutOfSync     Healthy
```

![Auto sync is enabled, but the application stays OutOfSync after a manual change](images/07-drift.png)

It says `Auto sync is enabled` but the application stays `OutOfSync` and the
deployment has `1` replica: auto-sync only reacts to a new commit, not to a
change of the cluster. That's what `selfHeal` is for, it's a new line of our
file:

```yaml
  syncPolicy:
    automated:
      selfHeal: true
```

```shell
kubectl apply -f /k8s/application.yml
sleep 10
kubectl get deploy tasks-api
```

```txt
NAME        READY   UP-TO-DATE   AVAILABLE   AGE
tasks-api   4/4     4            4           108s
```

Argo CD went back to the `4` replicas by itself, the cluster must look like
Git. Git won, it stays the only source of truth.

#### Prune

What happens when we remove a file from Git ? Let's add a config map into the
chart first:

```yaml
# tasks/templates/configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ .Release.Name }}-notes
data:
  hello: from git
```

```shell
cd tasks
git add .
git commit -m "add a configmap"
git push
cd ..
kubectl -n argocd annotate application tasks argocd.argoproj.io/refresh=hard --overwrite
sleep 10
```

Then remove it from Git:

```shell
cd tasks
git rm templates/configmap.yaml
git commit -m "remove the configmap"
git push
cd ..
kubectl -n argocd annotate application tasks argocd.argoproj.io/refresh=hard --overwrite
sleep 10
kubectl -n argocd get app
kubectl get cm tasks-notes
```

```txt
NAME    SYNC STATUS   HEALTH STATUS
tasks   OutOfSync     Healthy
NAME          DATA   AGE
tasks-notes   1      20s
```

The application is `OutOfSync` but the config map is still there: by default
Argo CD never deletes anything, a resource removed from Git is only
marked as "to prune", that's the little bin icon in the interface:

![The config map has a bin icon, it's waiting to be pruned](images/08-prune.png)

It's a safety, someone can remove a file by mistake. We say that we trust
Git, with `prune: true`:

```yaml
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
```

This is the final `syncPolicy` of `k8s/application.yml`. A changed policy is
only used at the next read of Git, so we refresh again, and the config map
is gone:

```shell
kubectl apply -f /k8s/application.yml
kubectl -n argocd annotate application tasks argocd.argoproj.io/refresh=hard --overwrite
sleep 15
kubectl get cm tasks-notes
```

```txt
Error from server (NotFound): configmaps "tasks-notes" not found
```

#### History and rollback

Argo CD remembers every sync, click on `HISTORY AND ROLLBACK` at the top of the
application:

![The history of the syncs with their commit messages](images/09-history.png)

Each revision has a three dots menu with a `Rollback` entry. Let's go back to
the revision that has `3 replicas`, tho with the auto-sync enabled Argo CD would
go forward again to Git the second after the rollback. The interface proposes
to disable it for us, but then our file can't put it back (`kubectl apply` sees
no change). So we remove the `syncPolicy` of the application ourselves for a
moment (the file will be our reference to put it back):

```shell
kubectl -n argocd patch application tasks --type json -p '[{"op":"remove","path":"/spec/syncPolicy"}]'
```

Now use the `Rollback` entry of the revision `3 replicas` (then `OK`), and
look at the deployment:

```shell
kubectl get deploy tasks-api
kubectl -n argocd get app
```

```txt
NAME        READY   UP-TO-DATE   AVAILABLE   AGE
tasks-api   3/3     3            3           6m27s
NAME    SYNC STATUS   HEALTH STATUS
tasks   OutOfSync     Healthy
```

We are back to `3` replicas, and the application is `OutOfSync`: the cluster
runs an old revision, and Git still says `4`.

>[!NOTE]
>A rollback of Argo CD is an emergency exit, because Git still says `4`. The
>clean way to go back is to revert the commit into Git
>(`git revert HEAD && git push`) and let Argo CD follow, so Git is true again.

Put the auto-sync back from our file and Argo CD will go forward to Git:

```shell
kubectl apply -f /k8s/application.yml
kubectl -n argocd annotate application tasks argocd.argoproj.io/refresh=hard --overwrite
```

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
