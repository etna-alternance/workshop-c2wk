# Cheat sheet for Cron & Kubernetes CronJob

## Cron

### Preamble

Cron is a job scheduler on Unix-like operating systems, it runs commands
periodically at fixed times, dates, or intervals, without anyone sitting in
front of the machine.

Each user has their own list of jobs, the crontab (cron table): one line per
job, with when to launch it and what to launch. A small daemon, `cron`, reads
those lines and wakes up every minute to check if something has to run.

Without it, a backup or a cleaning depends on somebody remembering to type the
command, or on a script of your own with a `while true; sleep` loop that you
have to keep alive. With cron, the system does it for you, on time, even when
nobody is logged in, and it's already installed. The price: cron runs your
command alone, with almost nothing of your terminal, so a job that works by
hand can fail silently, we will see it. And if the machine is off at this time,
the job is skipped.

In this workshop we will write our own crontab on Linux (or WSL), launch a
small script every minute, make it fail the way it always fails the first
time, and fix it.

### Workshop

Cron is already into your machine, so let's open our crontab:

```shell
crontab -e
```

>[!WARNING]
>If you have `crontab: command not found`, install it with
>`sudo apt install cron`.
>
>On WSL without systemd, cron is not started by itself, you can check it with
>`service cron status` and start it with `sudo service cron start`.

The first time (on Ubuntu or Debian), it asks you which editor you want to
use:

```txt
no crontab for jean - using an empty one
Select an editor.  To change later, run select-editor again.
  1. /bin/nano        <---- easiest
  2. /usr/bin/vim.basic
  3. /bin/ed

Choose 1-3 [1]:
```

Your list can be different, it shows the editors installed on your machine.
Take whatever you want, tho if you are not `vim` friendly just press `Enter`
and you will have `nano`.

Then your crontab opens, and it's not empty at all:

```txt
# Edit this file to introduce tasks to be run by cron.
# 
# Each task to run has to be defined through a single line
# indicating with different fields when the task will be run
# and what command to run for the task
# 
# To define the time you can provide concrete values for
# minute (m), hour (h), day of month (dom), month (mon),
# and day of week (dow) or use '*' in these fields (for 'any').
# 
# Notice that tasks will be started based on the cron's system
# daemon's notion of time and timezones.
# 
# Output of the crontab jobs (including errors) is sent through
# email to the user the crontab file belongs to (unless redirected).
# 
# For example, you can run a backup of all your user accounts
# at 5 a.m every week with:
# 0 5 * * 1 tar -zcf /var/backups/home.tgz /home/
# 
# For more information see the manual pages of crontab(5) and cron(8)
# 
# m h  dom mon dow   command
```

A lot of text, but keep your calm, it's only comments (the `#` char) and it's
the whole syntax explained. Keep in mind the sentence about the email, we will
come back to it later.

Way too much text, let's remove the comments and only keep the last line as a
reminder:

```txt
# m h  dom mon dow   command
```

Much more simple to read, a job is one line with 5 time fields, then the
command. Save and quit (with `nano`: `CTRL+O`, `Enter`, then `CTRL+X`):

```txt
crontab: installing new crontab
```

#### Understand the 5 fields

The comment is a bit short, tho your system has its own crontab with a nice
drawing into it, let's look:

```shell
cat /etc/crontab
```

```txt
# Example of job definition:
# .---------------- minute (0 - 59)
# |  .------------- hour (0 - 23)
# |  |  .---------- day of month (1 - 31)
# |  |  |  .------- month (1 - 12) OR jan,feb,mar,apr ...
# |  |  |  |  .---- day of week (0 - 6) (Sunday=0 or 7) OR sun,mon,tue,wed,thu,fri,sat
# |  |  |  |  |
# *  *  *  *  * user-name command to be executed
```

This file is the crontab of the system, that's why it has a `user-name`
column. Ours doesn't have it, it's always us.

Each field is a value that must match the current time, and `*` means "any".
Let's read a few of them:

```txt
* * * * *      # every minute
*/5 * * * *    # every 5 minutes (minute 0, 5, 10...)
0 9 * * *      # every day at 9:00
0 9 * * 1-5    # at 9:00, from monday to friday
30 2 1 * *     # at 2:30, the first day of each month
```

We can see the special characters in them: `1-5` is a range (monday to
friday), `*/5` is a step (every 5), and `1,15` would be a list (the 1st and the
15th).

>[!TIP]
>Don't guess, paste your line into https://crontab.guru, it tells you in plain
>English when it runs.

#### Define a small script

Now we need something to launch. Let's create a folder for this workshop:

```shell
mkdir ~/cron-workshop
cd ~/cron-workshop
pwd
```

```txt
/home/jean/cron-workshop
```

Keep this path somewhere, we will need it (yours has your user name instead of
`jean`).

Let's create a `hello.sh` file that writes the date into a log:

```shell
#!/bin/bash
# hello.sh
echo "hello from cron, it is $(date)" >> hello.log
```

Make it executable and launch it:

```shell
chmod +x hello.sh
./hello.sh
cat hello.log
```

```txt
hello from cron, it is Tue Dec  1 09:59:02 UTC 2026
```

It works into our terminal, so now let's give it to cron.

#### Our first job

Open your crontab again:

```shell
crontab -e
```

And let's write our job exactly as we launched it into our terminal, every
minute:

```txt
# m h  dom mon dow   command
* * * * * ./hello.sh
```

Save and quit, you can check what cron has with:

```shell
crontab -l
```

```txt
# m h  dom mon dow   command
* * * * * ./hello.sh
```

Now let's watch our log, a new line should come every minute:

```shell
tail -f hello.log
```

```txt
hello from cron, it is Tue Dec  1 09:59:02 UTC 2026
```

Wait 2 or 3 minutes... nothing. Only the line of our own launch. Leave the
`tail` with `CTRL+C`.

#### Find cron's trace

Is cron even running our job ? cron writes what it does into the system logs,
let's read them:

```shell
journalctl -u cron --since "10 min ago"
```

(If you only see a `Hint` about other users, add `sudo` before. Without
systemd (WSL for example), the same lines are into the syslog: read them with
`grep CRON /var/log/syslog`.)

```txt
Dec 01 10:00:01 ubuntu cron[62]: (jean) RELOAD (crontabs/jean)
Dec 01 10:00:01 ubuntu CRON[331]: pam_unix(cron:session): session opened for user jean(uid=1001) by jean(uid=0)
Dec 01 10:00:01 ubuntu CRON[333]: (jean) CMD (./hello.sh)
Dec 01 10:00:01 ubuntu CRON[331]: (CRON) info (No MTA installed, discarding output)
Dec 01 10:00:01 ubuntu CRON[331]: pam_unix(cron:session): session closed for user jean
```

Let's decrypt it: `RELOAD (crontabs/jean)` means cron saw that our crontab
changed and read it again, `session opened for user jean` is cron logging in as
us to launch the job, and `(jean) CMD (./hello.sh)` tells our command was
launched, so cron did its job. The last interesting one is `No MTA installed,
discarding output`, here is our problem.

Remember the sentence of the header: the output of a job is sent by email.
An MTA is a mail server, we don't have one, so cron throws the output away.
And our script doesn't print anything when it works, so it was an error.

#### Catch the output

We don't want an email, we want a file. Let's change our job to send
everything into a `cron.log` file, with its full path since cron is clearly not
where we think:

```txt
# m h  dom mon dow   command
* * * * * ./hello.sh >> /home/jean/cron-workshop/cron.log 2>&1
```

Here `>> /home/jean/cron-workshop/cron.log` adds the output at the end of the
file, and `2>&1` sends the errors (`2`) to the same place as the output (`1`).

Wait a minute, then:

```shell
cat cron.log
```

```txt
/bin/sh: 1: ./hello.sh: not found
```

Now we can see the error, let's decrypt it: `/bin/sh` means cron doesn't use
our terminal, it launches our line with `sh`, and `./hello.sh: not found` means
there is no `hello.sh` where cron is.

The interesting part is the `./`: it means "into the current folder", and cron
doesn't start into our folder, it starts into our home folder
(`/home/jean`). It's the classic cron trap, a job that works into the terminal
and not into cron, because cron has none of what our terminal has.

#### Fix the job

So let's tell cron where to go before launching anything:

```txt
# m h  dom mon dow   command
* * * * * cd /home/jean/cron-workshop && ./hello.sh >> cron.log 2>&1
```

We've defined here a job that goes into our folder with the full path, and
only if it worked (`&&`) launches our script. From there `./hello.sh`,
`hello.log` and `cron.log` are found into the right folder.

```shell
tail -f hello.log
```

```txt
hello from cron, it is Tue Dec  1 09:59:02 UTC 2026
hello from cron, it is Tue Dec  1 10:03:01 UTC 2026
hello from cron, it is Tue Dec  1 10:04:01 UTC 2026
```

A new line every minute without anybody typing anything, our job works !

And `cron.log` gets no new line while nothing goes wrong.

>[!NOTE]
>The folder is not the only thing missing, cron also gives a very small
>environment to the jobs. Here is what a `* * * * * env > /tmp/env.txt` job
>sees:
>
>```txt
>HOME=/home/jean
>LOGNAME=jean
>PATH=/usr/bin:/bin
>LANG=C.UTF-8
>SHELL=/bin/sh
>PWD=/home/jean
>```
>
>Nothing from your `~/.bashrc` or `~/.profile`: no alias, no `~/.local/bin`,
>no `node` installed with `nvm`... If your job needs a command from there, put
>the full path of the command, or define the `PATH` at the top of the crontab:
>
>```txt
>PATH=/home/jean/.local/bin:/usr/local/bin:/usr/bin:/bin
>```
>
>See more here: `man 5 crontab`

#### Remove the job

First let's save our crontab into a file, it's a simple text:

```shell
crontab -l > crontab.txt
```

If you want it back one day, `crontab crontab.txt` gives the file to cron.

To remove a job, you can open `crontab -e` and delete its line. Or remove the
whole crontab at once:

```shell
crontab -r
```

`crontab -r` deletes all your jobs, **WITHOUT ANY CONFIRMATION**, and the `r`
is right next to the `e` on the keyboard. That's why we saved it before.

```shell
crontab -l
```

```txt
no crontab for jean
```

---
## Kubernetes CronJob

### Preamble

A CronJob is the cron of Kubernetes, the official doc says it in one sentence:

>One CronJob object is like one line of a _crontab_ (cron table) file on a
>Unix system. It runs a Job periodically on a given schedule, written in
>[Cron](https://en.wikipedia.org/wiki/Cron) format.
>
>https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/

The difference is that the command doesn't run on a machine that we chose,
each time it's a new pod that the cluster launches wherever it wants, does its
work and stops.

With a cron on one machine, if this machine is gone, the job is gone, and
its crontab is a file that nobody versions. With a CronJob the schedule is a
YAML file like the rest of the cluster, the cluster finds a node that is alive
for each run, and every run keeps its own logs. The price: a whole cluster to
run a command, and the pod of each run needs time to start.

In this workshop we will launch a `busybox` container every minute into a
k3s cluster, read what it printed, and tell Kubernetes how many old runs it
keeps.

### Workshop

I'm using the cluster of the [K8S workshop](../K8S/README.md), we will not
explain it again, so copy its `compose.yml` into our folder. Here nothing has
to be reached from our machine, so we can remove the `ports`:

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

Launch it with the same alias:

```shell
mkdir k8s
docker compose up -d
alias kubectl="docker compose exec -T server kubectl"
```

And wait for the nodes to be ready (around `20` seconds):

```shell
kubectl get nodes
```

```txt
NAME     STATUS   ROLES           AGE   VERSION
agent    Ready    <none>          0s    v1.37.2+k3s1
server   Ready    control-plane   10s   v1.37.2+k3s1
```

#### Define the CronJob

Same trick as for the deployment of the K8S workshop, `kubectl` writes the
file for us. Let's ask for a `busybox` that says hello every minute, with the
same 5 fields as our crontab:

```shell
kubectl create cronjob hello --image=busybox:1.38 --schedule="* * * * *" --dry-run=client -o yaml -- sh -c 'echo "hello from kubernetes, it is $(date)"' > k8s/cronjob.yml
```

Nothing on the screen, it went into the file. Let's read it:

```shell
cat k8s/cronjob.yml
```

```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: hello
spec:
  jobTemplate:
    metadata:
      name: hello
    spec:
      template:
        metadata: {}
        spec:
          containers:
          - command:
            - sh
            - -c
            - echo "hello from kubernetes, it is $(date)"
            image: busybox:1.38
            name: hello
            resources: {}
          restartPolicy: OnFailure
  schedule: '* * * * *'
status: {}
```

Let's remove the empty fields (`metadata: {}`, `resources` and `status`) and
the name of the `jobTemplate`, Kubernetes gives its own names to the jobs:

```yaml
apiVersion: batch/v1
kind: CronJob                   # what we are describing
metadata:
  name: hello                   # name of the cronjob
spec:
  jobTemplate:                  # the model of the job created at each run
    spec:
      template:                 # the model of the pod created by the job
        spec:
          containers:
          - command:            # our command, the line of our crontab
            - sh
            - -c
            - echo "hello from kubernetes, it is $(date)"
            image: busybox:1.38
            name: hello
          restartPolicy: OnFailure  # if the command fails, launch it again
  schedule: '* * * * *'         # when, same syntax as cron
```

This part seems difficult to understand because of the 3 levels, but we simply
have: a cronjob creates a job at each `schedule`, and the job creates a pod
that runs our command until it's done.

The `schedule` is exactly our 5 fields from the cron part, the doc even draws
the same thing:

>```
># ┌───────────── minute (0 - 59)
># │ ┌───────────── hour (0 - 23)
># │ │ ┌───────────── day of the month (1 - 31)
># │ │ │ ┌───────────── month (1 - 12)
># │ │ │ │ ┌───────────── day of the week (0 - 6) (Sunday to Saturday)
># │ │ │ │ │                                   OR sun, mon, tue, wed, thu, fri, sat
># │ │ │ │ │
># │ │ │ │ │
># * * * * *
>```
>
>https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/#schedule-syntax

Now we can give the file to the cluster:

```shell
kubectl apply -f /k8s/cronjob.yml
```

#### Watch it run

```shell
kubectl get cronjob,jobs,pods
```

```txt
NAME                  SCHEDULE    TIMEZONE   SUSPEND   ACTIVE   LAST SCHEDULE   AGE
cronjob.batch/hello   * * * * *   <none>     False     0        <none>          0s
```

Only the cronjob for now, it waits for the next minute. Run the same command
again a bit later:

```txt
NAME                  SCHEDULE    TIMEZONE   SUSPEND   ACTIVE   LAST SCHEDULE   AGE
cronjob.batch/hello   * * * * *   <none>     False     0        4s              14s

NAME                       STATUS     COMPLETIONS   DURATION   AGE
job.batch/hello-29935313   Complete   1/1           4s         4s

NAME                       READY   STATUS      RESTARTS   AGE
pod/hello-29935313-5sfgm   0/1     Completed   0          4s
```

Our cronjob created a job, which created a pod, and the pod is already
`Completed`: it printed its line and stopped, it's the normal end of a job.

What did it print ? Let's read the logs of the pod (take one of your own
names):

```shell
kubectl logs pod/hello-29935313-5sfgm
```

```txt
hello from kubernetes, it is Tue Dec  1 09:53:02 UTC 2026
```

No mail and no MTA here, the output of each run stays with its pod.

#### Keep less history

Let's wait a few minutes and look again:

```shell
kubectl get cronjob,jobs,pods
```

```txt
NAME                  SCHEDULE    TIMEZONE   SUSPEND   ACTIVE   LAST SCHEDULE   AGE
cronjob.batch/hello   * * * * *   <none>     False     0        6s              3m16s

NAME                       STATUS     COMPLETIONS   DURATION   AGE
job.batch/hello-29935314   Complete   1/1           3s         2m6s
job.batch/hello-29935315   Complete   1/1           3s         66s
job.batch/hello-29935316   Complete   1/1           3s         6s

NAME                       READY   STATUS      RESTARTS   AGE
pod/hello-29935314-cwcdr   0/1     Completed   0          2m6s
pod/hello-29935315-zwknp   0/1     Completed   0          66s
pod/hello-29935316-jfmxz   0/1     Completed   0          6s
```

4 runs and only 3 jobs, the first one is gone. So, why 3 ? Let's scrap the
doc, into the "Jobs history limits" part:

>`.spec.successfulJobsHistoryLimit`: This field specifies the number of
>successful finished jobs to keep. The default value is `3`. Setting this
>field to `0` will not keep any successful jobs.
>
>https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/#jobs-history-limits

Let's put here `1`, at the end of the `spec`:

```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: hello
spec:
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - command:
            - sh
            - -c
            - echo "hello from kubernetes, it is $(date)"
            image: busybox:1.38
            name: hello
          restartPolicy: OnFailure
  schedule: '* * * * *'
  successfulJobsHistoryLimit: 1
```

```shell
kubectl apply -f /k8s/cronjob.yml
kubectl get cronjob,jobs,pods
```

```txt
NAME                  SCHEDULE    TIMEZONE   SUSPEND   ACTIVE   LAST SCHEDULE   AGE
cronjob.batch/hello   * * * * *   <none>     False     0        11s             3m21s

NAME                       STATUS     COMPLETIONS   DURATION   AGE
job.batch/hello-29935316   Complete   1/1           3s         11s

NAME                       READY   STATUS      RESTARTS   AGE
pod/hello-29935316-jfmxz   0/1     Completed   0          11s
```

Only the last run is kept, and the logs of the old ones are gone with them.

>[!NOTE]
>Our command takes 1 second, tho a backup can take longer than its schedule.
>By default (`Allow`) Kubernetes launches the next run anyway and both run at
>the same time, the `concurrencyPolicy` field changes it:
>
>>`Forbid`: The CronJob does not allow concurrent runs; if it is time for a
>>new Job run and the previous Job run hasn't finished yet, the CronJob skips
>>the new Job run.
>
>See more here: https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/#concurrency-policy

Like `crontab -r`, removing the cronjob removes its jobs and its pods:

```shell
kubectl delete cronjob hello
kubectl get cronjob,jobs,pods
```

```txt
No resources found in default namespace.
```

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
