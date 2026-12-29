# Cheat sheet for Kubernetes

## Kubernetes

### Preamble

Kubernetes, also known as K8s, is an open-source container orchestration
system for automating software deployment, scaling, and management.

With Docker we launch containers ourselves, on one machine. It can relaunch a
container that crashes (`restart: always`), tho it only knows its own machine:
if this machine dies at night, everything on it is dead until somebody wakes up,
and when it's full, you have to choose another one, connect to it and launch the
containers by hand.

With Kubernetes we put several machines together (a cluster) and we describe
what we want into a file ("3 copies of my application, always"). It's the
cluster that chooses the machines, spreads the copies on them, launches them
again when they die, somewhere else if needed, and replaces them one by one when
we change the version, without stopping the application. The price is a lot of
concepts to learn and a cluster to run: for one machine and a few containers,
Docker Compose is enough.

In this workshop we will launch a [k3s](https://k3s.io) cluster into Docker
with 2 nodes, a server and an agent, deploy a `Node.JS` micro-service on it in
3 copies, and make it crash to watch Kubernetes repair it.

### Workshop

k3s is a light Kubernetes, and its repository gives a file to launch it into
Docker, let's download it:

```shell
curl -o compose.yml https://raw.githubusercontent.com/k3s-io/k3s/main/docker-compose.yml
```

Here is what you have into the file:

```yaml
# to run define K3S_TOKEN, K3S_VERSION is optional, eg:
#   K3S_TOKEN=${RANDOM}${RANDOM}${RANDOM} docker-compose up

services:

  server:
    image: "rancher/k3s:${K3S_VERSION:-latest}"
    command: server
    tmpfs:
    - /run
    - /var/run
    ulimits:
      nproc: 65535
      nofile:
        soft: 65535
        hard: 65535
    privileged: true
    restart: always
    environment:
    - K3S_TOKEN=${K3S_TOKEN:?err}
    - K3S_KUBECONFIG_OUTPUT=/output/kubeconfig.yaml
    - K3S_KUBECONFIG_MODE=666
    volumes:
    - k3s-server:/var/lib/rancher/k3s
    # This is just so that we get the kubeconfig file out
    - .:/output
    ports:
    - 6443:6443  # Kubernetes API Server
    - 80:80      # Ingress controller port 80
    - 443:443    # Ingress controller port 443

  agent:
    image: "rancher/k3s:${K3S_VERSION:-latest}"
    tmpfs:
    - /run
    - /var/run
    ulimits:
      nproc: 65535
      nofile:
        soft: 65535
        hard: 65535
    privileged: true
    restart: always
    environment:
    - K3S_URL=https://server:6443
    - K3S_TOKEN=${K3S_TOKEN:?err}
    volumes:
    - k3s-agent:/var/lib/rancher/k3s

volumes:
  k3s-server: {}
  k3s-agent: {}
```

A lot of options, but keep your calm, we can see our 2 nodes: the `server`,
the head of the cluster that takes the decisions, and the `agent`, a machine
that only runs what the server gives to it. Each node is a container here, in
real life it's a real machine or a VM.

Let's remove what we don't need (the limits, the restart, the kubeconfig and
the volumes) and put our own values:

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
    volumes:
      - ./k8s:/k8s
    ports:
      - "8080:30080"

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
```

We pin the `image` version (the `latest` tag moves, and the workshop must
work the same tomorrow). The `hostname` is the name that the node will have
into the cluster. `privileged` and `tmpfs` are there because a node launches
containers itself, so it needs more rights than a normal container.

`K3S_TOKEN` is the secret that an agent must know to join the cluster, and
`K3S_URL` tells the agent where the server is. `./k8s:/k8s` is a folder shared
with the server, we will put our Kubernetes files into it. And `8080:30080`,
we will come back to this port later.

>[!WARNING]
>A privileged container and a token written in clear, **ONLY IN LOCAL STATE**.

Now you can launch your cluster !

```shell
mkdir k8s
docker compose up -d
```

We talk to a cluster with the `kubectl` command, it's already into the server
container, so let's create an alias to use it as if it was installed on our
machine:

```shell
alias kubectl="docker compose exec -T server kubectl"
```

>[!NOTE]
>The alias only lives into your current terminal, and only works from the
>folder of the `compose.yml`. Create it again if you open another terminal.

You can check if the nodes are ready, it takes around `20` seconds (before that
you can have a `connection refused`, just try again):

```shell
kubectl get nodes
```

```txt
NAME     STATUS   ROLES           AGE   VERSION
agent    Ready    <none>          3s    v1.37.2+k3s1
server   Ready    control-plane   12s   v1.37.2+k3s1
```

#### Define the micro-service

Now we need something to deploy. Initialize the Node.JS project and install
[Express](https://expressjs.com/):

```shell
npm init -y
npm pkg set type=module
npm i express
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` lets us use
`import`, and `npm i express` installs the web framework.

At the top of the project let's create a `server.js` file:

```js
// server.js
import express from 'express'
import os from 'os'

const app = express()
const port = process.env.PORT || 8080

app.get('/', (req, res) => {
    return res.status(200).json({ message: 'hello from kubernetes', pod: os.hostname() })
})

app.post('/crash', (req, res) => {
    console.log('crash asked, bye')

    process.exit(1)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

We've defined here two routes: `/` answers with the hostname of the machine
(we will see why just after), and `/crash` kills the process, a pretty rude
way to simulate a bug.

Then a `Dockerfile`:

```dockerfile
FROM node:26-alpine

WORKDIR /app

COPY package.json .

RUN npm i

COPY server.js .

EXPOSE 8080

CMD ["node", "server.js"]
```

And let's build the image, with a name and a version:

```shell
docker build -t hello:v1 .
```

The image is now into our Docker, tho our nodes have no idea of what is into
our Docker, they have their own store of images. So we have to give it to
both of them:

```shell
docker save hello:v1 | docker compose exec -T server ctr images import -
docker save hello:v1 | docker compose exec -T agent ctr images import -
```

>[!NOTE]
>In real life the image is pushed on a registry (Docker Hub, GitLab...) and
>the nodes pull it from there. We will not overexplain this part, the import
>is a basic trick for a local cluster.

#### Define a deployment

Kubernetes doesn't launch a container directly, it launches a pod: a small
box with one container into it (sometimes more). But a pod alone is like a
container alone, if it dies it's finished. This is the job of a deployment: we
tell how many copies of a pod we want, and Kubernetes makes sure that it's
always true. `kubectl` can write the file for us with the
`--dry-run=client -o yaml` options, it creates nothing and only prints the
file:

```shell
kubectl create deployment hello --image=hello:v1 --replicas=3 --dry-run=client -o yaml > k8s/deployment.yml
```

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  labels:
    app: hello
  name: hello
spec:
  replicas: 3
  selector:
    matchLabels:
      app: hello
  strategy: {}
  template:
    metadata:
      labels:
        app: hello
    spec:
      containers:
      - image: hello:v1
        name: hello
        resources: {}
status: {}
```

Let's remove the empty fields (`strategy`, `resources` and `status`) and
understand the rest:

```yaml
apiVersion: apps/v1
kind: Deployment            # what we are describing
metadata:
  labels:
    app: hello
  name: hello               # name of the deployment
spec:
  replicas: 3               # number of pods that we want
  selector:
    matchLabels:
      app: hello            # the deployment owns the pods with this label
  template:                 # the model used to create each pod
    metadata:
      labels:
        app: hello          # label put on each pod
    spec:
      containers:
      - image: hello:v1     # our image
        name: hello
```

The interesting part is the label: the deployment doesn't keep a list of its
pods, it counts the pods that have the `app: hello` label, and if there are
less than `3` it creates new ones from the `template`.

Now we can give the file to the cluster, the path is the one into the server
container:

```shell
kubectl apply -f /k8s/deployment.yml
```

```shell
kubectl get pods -o wide
```

```txt
NAME                    READY   STATUS    RESTARTS   AGE   IP          NODE     NOMINATED NODE   READINESS GATES
hello-f545ddc6f-gsczx   1/1     Running   0          10s   10.42.1.7   agent    <none>           <none>
hello-f545ddc6f-t66m5   1/1     Running   0          10s   10.42.1.6   agent    <none>           <none>
hello-f545ddc6f-vrgrh   1/1     Running   0          10s   10.42.0.9   server   <none>           <none>
```

>[!NOTE]
>We never created a pod ourselves, the deployment did it in the backstage.

We have our 3 pods, and the `NODE` column shows that Kubernetes spread them on
our 2 nodes by itself.

Let's remove one (take one of your own names):

```shell
kubectl delete pod hello-f545ddc6f-gsczx --wait=false
```

```shell
kubectl get pods
```

```txt
NAME                    READY   STATUS        RESTARTS   AGE
hello-f545ddc6f-gsczx   1/1     Terminating   0          63s
hello-f545ddc6f-lgcxm   1/1     Running       0          2s
hello-f545ddc6f-t66m5   1/1     Running       0          63s
hello-f545ddc6f-vrgrh   1/1     Running       0          63s
```

The old pod is not even finished to stop and a new one is already running,
look at its `AGE`. We asked for 3, Kubernetes saw 2, it created one.

#### Define a service

Our pods are running, tho we can't call them: each one has its own IP into the
cluster, and it changes each time a pod is recreated. A service gives one
stable address in front of all the pods that have a label.

Same trick to have the file:

```shell
kubectl expose deployment hello --type=NodePort --port=8080 --dry-run=client -o yaml > k8s/service.yml
```

```yaml
apiVersion: v1
kind: Service
metadata:
  labels:
    app: hello
  name: hello
spec:
  ports:
  - port: 8080
    protocol: TCP
    targetPort: 8080
  selector:
    app: hello
  type: NodePort
status:
  loadBalancer: {}
```

Let's remove the un-used parts and add one line, the `nodePort`:

```yaml
apiVersion: v1
kind: Service
metadata:
  labels:
    app: hello
  name: hello
spec:
  ports:
  - port: 8080              # port of the service into the cluster
    targetPort: 8080        # port of our micro-service into the pods
    nodePort: 30080         # port opened on every node of the cluster
  selector:
    app: hello              # send the requests to the pods with this label
  type: NodePort
```

With the `NodePort` type the service is reachable from outside of the cluster
on a port of the nodes, here `30080`. It's the port that we linked to our
machine into the `compose.yml` with `8080:30080`.

```shell
kubectl apply -f /k8s/service.yml
```

Now call it a few times:

```shell
curl http://localhost:8080
```

```txt
{"message":"hello from kubernetes","pod":"hello-f545ddc6f-lgcxm"}
{"message":"hello from kubernetes","pod":"hello-f545ddc6f-lgcxm"}
{"message":"hello from kubernetes","pod":"hello-f545ddc6f-t66m5"}
{"message":"hello from kubernetes","pod":"hello-f545ddc6f-vrgrh"}
```

The hostname of a pod is its name, so we can see that it's not always the same
one that answers, the service shares the requests between our 3 pods.

#### Scale the deployment

We want more pods ? Change `replicas: 3` to `replicas: 5` into the
`k8s/deployment.yml` and give the file again:

```shell
kubectl apply -f /k8s/deployment.yml
```

```shell
kubectl get pods
```

You should now see 5 `Running` pods (the one we deleted just before may still
be listed as `Terminating`), and from here the file `k8s/deployment.yml` keeps
`replicas: 5`. We never say "create 2 pods", we only change the number that we
want and Kubernetes does the difference. Put a smaller number and it
removes some.

#### Crash the micro-service

Now the best part. Open a second terminal (don't forget the alias) and watch
the pods in live with the `-w` option:

```shell
kubectl get pods -w
```

Into the first terminal, let's call our micro-service in a loop:

```shell
while true; do curl -s --max-time 2 http://localhost:8080; echo; sleep 0.5; done
```

And into a third one, crash it:

```shell
curl -X POST http://localhost:8080/crash
```

```txt
curl: (52) Empty reply from server
```

The pod that received the request is dead, so look at your two other
terminals. The loop is still answering with the other pods (you may lose one
request, the time for Kubernetes to notice), and the dead one is back after a
second with `1` into the `RESTARTS` column:

```txt
hello-f545ddc6f-h2fjp   0/1     Error     0            39s
hello-f545ddc6f-h2fjp   1/1     Running   1 (1s ago)   39s
```

>[!NOTE]
>If you crash it a lot of times, Kubernetes waits longer and longer before each
>restart (the status is `CrashLoopBackOff`). When all the pods are waiting,
>nothing answers anymore, you didn't break the cluster, they come back alone.

And if your loop is still running, just crash it again !

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
