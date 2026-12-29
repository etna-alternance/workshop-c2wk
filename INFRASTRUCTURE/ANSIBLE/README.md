# Cheat sheet for Ansible

## Ansible

### Preamble

Ansible is an open-source software platform for remote configuring and managing
computers. It's a suite of software tools that enables infrastructure as code.

A new VM is empty: we have to install Git, Python, Node.JS, Docker... The usual
way is to connect with `ssh` and paste commands found into 5 different docs, do
it again on the next VM, and 3 months later nobody remembers what was done. With
Ansible we describe what we want into files: one command prepares 1 VM or 30 the
same way, and we can launch it again whenever we want, it only changes what is
missing. There is nothing to install on the VMs, `ssh` and Python are enough.
The price is one more language to learn, for a single command on a single
machine `ssh` is faster.

In this workshop we will prepare 2 VMs with everything we need to develop (Git,
Python, `Node.JS 26` and Docker, usable without `sudo`), then set up a `k3s`
cluster among them, a server and an agent. You will find various theoretical
terminology, know them will ease the learning of this technology.

### Workshop

I'm using the 2 VMs of the [Vagrant workshop](../VAGRANT/README.md), so launch
`vagrant up` into its folder if they are stopped. Next to this `vagrant` folder,
let's create ours and initialize the Ansible configuration creating the
`ansible.cfg`:

```shell
mkdir ansible
cd ansible
ansible-config init --disabled > ansible.cfg
```

It's a really long long long file, but here you can find all the possible
configurations, it's well documented. We only need 3 lines of it, so let's find
them, remove the `;` at the start (it's a comment) and change their value:

```ini
inventory=inventory.ini
host_key_checking=False
interpreter_python=auto_silent
```

- `inventory` is the file with the list of our VMs, we create it just after.
- `host_key_checking`, otherwise ansible refuses to connect to a machine that
  your ssh has never seen, here our new vms.
- `interpreter_python` lets ansible use the Python of the VM without a warning
  at each launch.

>[!TIP]
>Use CTRL+F, it's a very large dense file

#### Define our hosts

We can create now at the top project an `inventory.ini` file, let's fill it with
information:

```ini
[dev]
vm1 ansible_host=192.168.50.10 ansible_ssh_private_key_file=../vagrant/.vagrant/machines/vm1/virtualbox/private_key
vm2 ansible_host=192.168.50.20 ansible_ssh_private_key_file=../vagrant/.vagrant/machines/vm2/virtualbox/private_key

[all:vars]
ansible_user=vagrant
```

We've defined here a group `dev` with our 2 VMs: their ip, and the ssh private
key that Vagrant generated for each of them, needed by ansible to connect itself
into the vm. `[all:vars]` is for all the VMs, here the user is `vagrant`.

>[!NOTE]
>If you have your VMs on [EtnaCloud](https://cloud.etna.io), you don't need
>Vagrant, it's exactly the same with them. They are based on `Debian 12` and
>this workshop works on both.
>
>Put your ssh key into each VM with `ssh-copy-id USER@IP`, and then the ip is
>enough, with the user of your VMs:
>
>```ini
>[dev]
>vm1 ansible_host=IP_OF_YOUR_VM
>vm2 ansible_host=IP_OF_YOUR_OTHER_VM
>
>[all:vars]
>ansible_user=USER_OF_YOUR_VM
>```
>
>You have to be connected to the network of the school, or to its VPN. If `sudo`
>asks for a password into your VM, add `--ask-become-pass` to each
>`ansible-playbook` command.

You can check if the vms are reachable from ansible point of view:

```shell
ansible dev -m ping
```

```txt
vm1 | SUCCESS => {
    "ansible_facts": {
        "discovered_interpreter_python": "/usr/bin/python3.14"
    },
    "changed": false,
    "ping": "pong"
}
vm2 | SUCCESS => {
    "ansible_facts": {
        "discovered_interpreter_python": "/usr/bin/python3.14"
    },
    "changed": false,
    "ping": "pong"
}
```

#### Define a dev role

Now we will create a role using ansible galaxy, with everything that a
developer needs:

```shell
ansible-galaxy role init roles/dev
```

>[!NOTE]
>An Ansible Role is a self-contained, portable unit of Ansible automation that
>serves as the preferred method for grouping related tasks and associated
>variables, files, handlers, and other assets in a known file structure.
>
>While automation tasks can be written exclusively in an Ansible Playbook,
>Ansible Roles allow you to create bundles of automation content that can be run
>in 1 or more plays, reused across playbooks, and shared with other users in
>collections.
>
> See more here: https://www.redhat.com/en/topics/automation/what-is-an-ansible-role

Let's understand the whole structure:

```tree
.
├── ansible.cfg
└── roles
    └── dev                 # this hierarchy represents a "role"
        ├── defaults 
        │   └── main.yml    # default lower priority variables for this role
        ├── files           # static files that will copy as-is to the remote host
        ├── handlers 
        │   └── main.yml    # task that only runs when another task notifies it
        ├── meta
        │   └── main.yml    # declare metadata and dependencies
        ├── README.md
        ├── tasks
        │   └── main.yml    # core of a role, defining steps to executes, can be split
        ├── templates       # files that contain Jinja2 variables
        ├── tests           
        │   ├── inventory   # standalone inventory
        │   └── test.yml    # standalone mini-playbook to test in localhost
        └── vars
            └── main.yml    # default high priority variables for this role
```

We will use 4 of them: `tasks`, `defaults`, `files` and `handlers`. Let's start
with the `tasks` folder, everything begins into its `main.yml`.

#### Install Git and Python

Let's learn how can we define a simple installation step:

```yaml
#SPDX-License-Identifier: MIT-0
---
# tasks file for roles/dev
- name: Install Git and Python  # name of the task
  ansible.builtin.apt:          # use the builtin ansible package manager apt
    name:                       # name of the packages desired
      - git
      - python3
      - python3-pip
      - python3-venv
      - python3-debian          # used by ansible itself to add a repository
    state: present              # the package state (here: present = must be installed)
    update_cache: true          # update the package manager cache (= apt update)
    cache_valid_time: 86400     # do not run the cache update if ran within the last X seconds
```

The interesting part is `state: present`: we don't say "install Git", we say
"Git must be there". If it's already there, ansible has nothing to do.

Now at the top of the project let's create a `dev.yml` file, it's what we call a
playbook, it says which role goes on which VMs:

```yaml
---
- name: Install the dev tools
  hosts: dev
  become: true
  roles:
    - dev
```

We defined here a host, here `dev`, where loading the `dev` role (ansible is
going to look into `roles/dev`) and we simply say any tasks are going to be run
with `sudo` using `become: true`.

You can check the syntax using this command:

```shell
ansible-playbook dev.yml --syntax-check
```

And if it's good, launch it !

```shell
ansible-playbook dev.yml
```

```txt
PLAY [Install the dev tools] ********************

TASK [Gathering Facts] ********************
ok: [vm2]
ok: [vm1]

TASK [dev : Install Git and Python] ********************
changed: [vm1]
changed: [vm2]

PLAY RECAP ********************
vm1 : ok=2 changed=1 unreachable=0 failed=0 skipped=0 rescued=0 ignored=0
vm2 : ok=2 changed=1 unreachable=0 failed=0 skipped=0 rescued=0 ignored=0
```

The 2 VMs are done at the same time, and `changed=1` says that ansible had to
install something. Let's launch exactly the same command again:

```txt
PLAY [Install the dev tools] ********************

TASK [Gathering Facts] ********************
ok: [vm1]
ok: [vm2]

TASK [dev : Install Git and Python] ********************
ok: [vm1]
ok: [vm2]

PLAY RECAP ********************
vm1 : ok=2 changed=0 unreachable=0 failed=0 skipped=0 rescued=0 ignored=0
vm2 : ok=2 changed=0 unreachable=0 failed=0 skipped=0 rescued=0 ignored=0
```

`changed=0`, everything is already there so nothing was touched. This is called
being idempotent, and it's why we can launch a playbook after each change
without being afraid of breaking the VM.

#### Configure Git

Installing is good, tho a tool also has to be configured. Git needs our name and
our email before the first commit, let's put them into variables. Create a
`vars.yml` file into `group_vars/dev`, ansible loads it alone for the `dev`
group:

```shell
mkdir -p group_vars/dev
```

```yml
git_name: Your Name
git_email: you@example.com
```

Then add this task at the end of `roles/dev/tasks/main.yml`:

```yaml
- name: Configure Git
  community.general.git_config:
    scope: global
    name: "{{ item.name }}"
    value: "{{ item.value }}"
  loop:
    - { name: user.name, value: "{{ git_name }}" }
    - { name: user.email, value: "{{ git_email }}" }
    - { name: init.defaultBranch, value: main }
  become: false
```

- `git_config` is the module that launches `git config --global` for us.
- `loop` launches the task one time for each line, `item` is the current one.
- `{{ git_name }}` is replaced by our variable.
- `become: false`, because here we don't want `sudo`: it would configure the Git
  of `root` and not ours.

>[!NOTE]
>`community.general` comes with the `ansible` package. If you only have
>`ansible-core`, install it:
>
>```shell
>ansible-galaxy collection install community.general
>```

#### Install Node.JS

Let's look at the version of Node.JS that our VMs know:

```shell
ansible dev -a "apt-cache policy nodejs"
```

```txt
vm1 | CHANGED | rc=0 >>
nodejs:
  Installed: (none)
  Candidate: 22.22.1+dfsg+~cs22.19.15-1ubuntu1
  Version table:
     22.22.1+dfsg+~cs22.19.15-1ubuntu1 500
        500 http://us.archive.ubuntu.com/ubuntu resolute/universe amd64 Packages
vm2 | CHANGED | rc=0 >>
nodejs:
  Installed: (none)
  Candidate: 22.22.1+dfsg+~cs22.19.15-1ubuntu1
  Version table:
     22.22.1+dfsg+~cs22.19.15-1ubuntu1 500
        500 http://us.archive.ubuntu.com/ubuntu resolute/universe amd64 Packages
```

>[!NOTE]
>`ansible dev -a "..."` launches one command on all the VMs without any
>playbook, useful to check something. Don't install things with it, nobody would
>know after what was done.

It's not the version that we want, so we have to add the repository of
[NodeSource](https://github.com/nodesource/distributions), which has all of
them. Let's create a `node.yml` file into the `tasks` folder:

```yaml
# node.yml
---
- name: Add the NodeSource repository
  ansible.builtin.deb822_repository:
    name: nodesource
    uris: "https://deb.nodesource.com/node_{{ node_version }}.x"
    suites: nodistro
    components: main
    signed_by: https://deb.nodesource.com/gpgkey/nodesource.gpg.key

- name: Install Node.JS
  ansible.builtin.apt:
    name: nodejs
    state: present
    update_cache: true
```

The first task adds the address of the repository and its key, `apt` uses this
key to check that the packages really come from them. The second one is the same
as for Git. `nodistro` means that it's the same repository for Debian and
Ubuntu.

`node_version` is a variable, let's put its default value into
`roles/dev/defaults/main.yml`:

```yaml
#SPDX-License-Identifier: MIT-0
---
# defaults file for roles/dev
node_version: 26
```

And we have to tell to `main.yml` to load our new file, at the end:

```yaml
- name: Install Node.JS
  ansible.builtin.import_tasks: node.yml
```

#### Install Docker

Let's look into the [Docker documentation](https://docs.docker.com/engine/install/ubuntu/#install-using-the-repository),
it's the same thing: a repository to add, with its key, then 5 packages to
install. Create a `docker.yml` file into the `tasks` folder:

```yaml
# docker.yml
---
- name: Add the Docker repository
  ansible.builtin.deb822_repository:
    name: docker
    uris: "https://download.docker.com/linux/{{ ansible_facts.distribution | lower }}"
    suites: "{{ ansible_facts.distribution_release }}"
    components: stable
    signed_by: https://download.docker.com/linux/ubuntu/gpg

- name: Install Docker
  ansible.builtin.apt:
    name:
      - docker-ce
      - docker-ce-cli
      - containerd.io
      - docker-buildx-plugin
      - docker-compose-plugin
    state: present
    update_cache: true
```

`ansible_facts` is everything that ansible knows about the VM: it looks at it at
the start, this is the `Gathering Facts` line. Here
`ansible_facts.distribution` is `Ubuntu` or `Debian`, and
`ansible_facts.distribution_release` the name of its version (`resolute`,
`bookworm`...), so the same file works for both.

It's not finished, the documentation has a second page:
[the post-installation steps](https://docs.docker.com/engine/install/linux-postinstall/).
By default only `root` can use Docker, so we would type `sudo` before each
command. Let's scrap the doc:

>1. Create the `docker` group.
>2. Add your user to the `docker` group.
>3. Log out and log back in so that your group membership is re-evaluated.
>
>https://docs.docker.com/engine/install/linux-postinstall/#add-your-user-to-the-docker-group

The package already creates the group, so let's do the two others, at the end of
`docker.yml`:

```yaml
- name: Add our user to the docker group
  ansible.builtin.user:
    name: "{{ ansible_user }}"
    groups: docker
    append: true

- name: Log out and log back in
  ansible.builtin.meta: reset_connection
```

- `append: true` is super important: without it, our user would be removed
  from all its other groups, `sudo` included.
- `reset_connection` closes the ssh connection of ansible, the next one has the
  new group.

>[!WARNING]
>Being into the `docker` group is the same as being `root` on the VM. It's what
>we want on our dev VM, not on a server shared with other people.

The same page has two more steps: launch Docker when the VM starts, and limit
the size of the logs, because by default the logs of a container grow until the
disk is full. This one is a configuration file, so let's create a `daemon.json`
into the `roles/dev/files` folder:

```json
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
```

And the last two tasks of `docker.yml`:

```yaml
- name: Launch Docker when the VM starts
  ansible.builtin.service:
    name: docker
    state: started
    enabled: true

- name: Limit the size of the container logs
  ansible.builtin.copy:
    src: daemon.json
    dest: /etc/docker/daemon.json
    mode: "0644"
  notify: Restart Docker
```

`copy` puts our file into the VM (it looks alone into the `files` folder). Tho,
Docker reads this file only when it starts, so we have to restart it, but only
if the file has changed. It's the job of a handler: `notify` calls it by its
name, and it's launched at the end only if the task changed something. Let's
define it into `roles/dev/handlers/main.yml`:

```yaml
#SPDX-License-Identifier: MIT-0
---
# handlers file for roles/dev
- name: Restart Docker
  ansible.builtin.service:
    name: docker
    state: restarted
```

Now our `roles/dev/tasks/main.yml` is complete:

```yaml
#SPDX-License-Identifier: MIT-0
---
# tasks file for roles/dev
- name: Install Git and Python
  ansible.builtin.apt:
    name:
      - git
      - python3
      - python3-pip
      - python3-venv
      - python3-debian
    state: present
    update_cache: true
    cache_valid_time: 86400

- name: Configure Git
  community.general.git_config:
    scope: global
    name: "{{ item.name }}"
    value: "{{ item.value }}"
  loop:
    - { name: user.name, value: "{{ git_name }}" }
    - { name: user.email, value: "{{ git_email }}" }
    - { name: init.defaultBranch, value: main }
  become: false

- name: Install Node.JS
  ansible.builtin.import_tasks: node.yml

- name: Install Docker
  ansible.builtin.import_tasks: docker.yml
```

Just launch it !

```shell
ansible-playbook dev.yml
```

```txt
[...]
TASK [dev : Limit the size of the container logs] ********************
changed: [vm1]
changed: [vm2]

RUNNING HANDLER [dev : Restart Docker] ********************
changed: [vm1]
changed: [vm2]

PLAY RECAP ********************
vm1 : ok=11 changed=8 unreachable=0 failed=0 skipped=0 rescued=0 ignored=0
vm2 : ok=11 changed=8 unreachable=0 failed=0 skipped=0 rescued=0 ignored=0
```

#### Check our VMs

Let's ask Docker for a container, without `sudo`:

```shell
ansible dev -a "docker run --rm hello-world"
```

You must see `Hello from Docker!` for the 2 VMs. You can check the others the
same way:

```shell
ansible dev -a "node -v"
ansible dev -a "docker compose version"
ansible dev -a "git config --global --list"
```

```txt
vm1 | CHANGED | rc=0 >>
v26.15.1
vm2 | CHANGED | rc=0 >>
v26.15.1
vm1 | CHANGED | rc=0 >>
Docker Compose version v5.8.1
vm2 | CHANGED | rc=0 >>
Docker Compose version v5.8.1
vm1 | CHANGED | rc=0 >>
user.name=Your Name
user.email=you@example.com
init.defaultbranch=main
vm2 | CHANGED | rc=0 >>
user.name=Your Name
user.email=you@example.com
init.defaultbranch=main
```

So now, a new VM ? Add its line into the `inventory.ini`, launch the playbook,
and it has everything. Put this folder into a Git repository and all your team
has the same VM.

>[!TIP]
>You need another tool ? If it's into `apt`, one more line into the list of the
>first task is enough (`make`, `jq`, `htop`...).

#### Define a k3s role

Now let's do something that we really don't want to do by hand on each VM: a
Kubernetes cluster. We will use [k3s](https://k3s.io), a small Kubernetes, with
the `vm1` as the server (it decides) and the `vm2` as the agent (it launches the
containers).

```shell
ansible-galaxy role init roles/k3s
```

We will define first a global `curl` installation be able to pull `k3s` from
internet. So let's modify the `roles/k3s/tasks/main.yml`:

```yaml
#SPDX-License-Identifier: MIT-0
---
# tasks file for roles/k3s
- name: Install curl
  ansible.builtin.apt:
    name: curl
    state: present
    update_cache: true
    cache_valid_time: 86400
```

#### Define specifics installation

Now we will create two specific tasks for the k3s:
- `server`, for the server.
- `agent`, for the agent.

Let's look into the [k3s website](https://k3s.io) and let's find the command, if
you look to the top right of the website you can see:

```shell
curl -sfL https://get.k3s.io | sh -
```

Tho, are we setting up a server node ? an agent ? let's scrap the doc:
- https://docs.k3s.io/cli/server
- https://docs.k3s.io/cli/agent

We can easily see that the terminology is different:

>To launch the server: 
>```
>k3s server [OPTIONS]
>``` 
>
>https://docs.k3s.io/cli/server#k3s-server-cli-help

>To launch the agent:
>```
>k3s agent [OPTIONS]
>``` 
>
>https://docs.k3s.io/cli/agent#k3s-agent-cli-help

>[!WARNING]
>Both of them need a special key named `K3S_TOKEN` that can be found into the
>machine environment or be passed by argument, for this workshop we will put
>them into the environment, you may check this:
>
>- https://docs.k3s.io/cli/agent#cluster-options
>- https://docs.k3s.io/cli/server#cluster-options

From there we know how to launch both, so we can use a special trick from bash;
as it's shown in the k3s website, the installation command is 
`curl -sfL https://get.k3s.io | sh -s - `, this enables us to add the arguments
needed to correctly configure our cluster:

- `curl -sfL https://get.k3s.io | sh -s - server --node-ip {{ ansible_host }} --flannel-iface eth1`
- `curl -sfL https://get.k3s.io | sh -s - agent --node-ip {{ ansible_host }} --flannel-iface eth1`

For the other options: `--node-ip {{ ansible_host }} --flannel-iface eth1`, we
will not overexplain every networking configuration, but this one is a basic one
into a local multi-vms cluster.

>[!NOTE]
>Our Vagrant VMs have two network cards, and `eth1` is the one where they see
>each other. An EtnaCloud VM has only one, so remove `--node-ip` and
>`--flannel-iface` from both commands, `k3s` finds it alone.

We will then create `agent.yml` and `server.yml` into the `tasks` folder and
define the task for each of them:

Server:
```yml
# server.yml
---
- name: Install k3s server
  ansible.builtin.shell: curl -sfL https://get.k3s.io | sh -s - server --node-ip {{ ansible_host }} --flannel-iface eth1
  args:
    creates: /usr/local/bin/k3s
  environment:
    K3S_TOKEN: "{{ k3s_token }}"
```

Agent:
```yml
# agent.yml
---
- name: Install k3s agent
  ansible.builtin.shell: curl -sfL https://get.k3s.io | sh -s - agent --node-ip {{ ansible_host }} --flannel-iface eth1
  args:
    creates: /usr/local/bin/k3s
  environment:
    K3S_URL: "https://{{ hostvars[groups['server'][0]].ansible_host }}:6443"
    K3S_TOKEN: "{{ k3s_token }}"
```

We used the ansible builtin shell module, that allow us to execute commands into
the vms, let's decrypt the files: we use

```yml
  args:
    creates: /usr/local/bin/k3s
```

Those two lines are checking if the `k3s` binary exist on the machine, if not,
it will execute the shell command, otherwise it's skipping it. You must ensure
of the boundaries of any action that you do into an ansible script, because
the builtins `shell` and `command` are what we call "dumb module"; ansible has
no idea how to handle it correctly (is running twice this command is hazardous?
is it going to modify mandatory idempotent behaviors, etc.). 

```yml
  environment:
    K3S_TOKEN: "{{ k3s_token }}"
```

Those two lines are loading into the vm environment `K3S_TOKEN` pulling from
`k3s_token` var, we will see how to feed ansible from those variables securely.
The agent also needs `K3S_URL`, the address of the server (here: the ip of the
first host of the `server` group).

>[!WARNING]
>If the installation of the agent fails, `k3s` is already on the machine so the
>next launch skips it, and the agent never joins the server. Launch
>`sudo /usr/local/bin/k3s-agent-uninstall.sh` into the `vm2` before launching
>the playbook again.

#### Give a job to each VM

Our `inventory.ini` only knows the `dev` group, let's add the new ones:

```ini
[dev]
vm1 ansible_host=192.168.50.10 ansible_ssh_private_key_file=../vagrant/.vagrant/machines/vm1/virtualbox/private_key
vm2 ansible_host=192.168.50.20 ansible_ssh_private_key_file=../vagrant/.vagrant/machines/vm2/virtualbox/private_key

[server]
vm1

[agent]
vm2

[k3s:children]
server
agent

[all:vars]
ansible_user=vagrant
```

The interesting part is we're defining the `k3s` group children; as you saw
`[server]` is bind to `vm1` and `[agent]` is bind to `vm2`, this part is going to
be used by ansible to correctly identify them and launch the corresponding
tasks. The ip and the key are already into `[dev]`, no need to write them again.

At the top of the project let's create a `k3s.yml` playbook and fill it with our
configuration, first the generic one

```yaml
---
- hosts: k3s
  become: true
  roles:
    - k3s
```

Now we can define server and agent installation:

```yaml
- name: Install k3s server
  hosts: server
  become: true
  tasks:
    - ansible.builtin.import_role:
        name: k3s
        tasks_from: server

- name: Install k3s agents
  hosts: agent
  become: true
  tasks:
    - ansible.builtin.import_role:
        name: k3s
        tasks_from: agent
```

Same as the previous, but this time we're importing a specific task file for a
specific host:

- `hosts: server` -> `tasks_from: server`
- `hosts: agent` -> `tasks_from: agent`

With this configuration we have a complete pipeline to automatically install the
cluster correctly.

#### Defining secrets

We are going to put our secrets and encrypts them with a password, this step is
super important, we never want to see clear password or any clear sensible data.
**NEVER**

The `K3S_TOKEN` is one of them: anybody who has it can add a machine into our
cluster. Create a file `vars.yml` into `group_vars/k3s` to define vars and let's
put our `k3s_token`:

```shell
mkdir -p group_vars/k3s
```

```yml
k3s_token: "{{ vault_k3s_token }}"
```

>[!NOTE]
>vars files are still following the [`yaml`](https://yaml.org/) format.

>[!TIP]
>If you are not really `vim` friendly you can modify into the editor into 
>`ansible.cfg` at the line with the `;editor=` field to `nano` or your favorite
>editor.

Then create your secrets into `vault.yml`

```shell
ansible-vault create group_vars/k3s/vault.yml
```

Now you have to configure a password and write your secrets into the file
(still following the `yaml` format), here our token:

```yml
vault_k3s_token: "password"
```

You can, **ONLY IN LOCAL STATE**, create a `.vault_pass` file to let ansible
read the secrets from it, never commit it.

```shell
echo 'password' > .vault_pass && chmod 600 .vault_pass
```

You have to tell to ansible where to find the `.vault_pass` file in the
`ansible.cfg` finding this field: `;vault_password_file=` and putting the path.

Everything is ready, check the syntax and just launch it !

```shell
ansible-playbook k3s.yml --syntax-check
ansible-playbook k3s.yml
```

#### Use our cluster

Let's ask to the server which machines it knows, `-b` is the short version of
`become: true`:

```shell
ansible server -b -a "k3s kubectl get nodes"
```

```txt
vm1 | CHANGED | rc=0 >>
NAME   STATUS   ROLES           AGE   VERSION
vm1    Ready    control-plane   11s   v1.37.4+k3s1
vm2    Ready    <none>          3s    v1.37.4+k3s1
```

Our 2 VMs are only one cluster now. Let's launch 4 Nginx on it, without saying
where:

```shell
ansible server -b -a "k3s kubectl create deployment web --image nginx:1.31-alpine --replicas 4"
```

Wait a few seconds, and look where they are:

```shell
ansible server -b -a "k3s kubectl get pods -o wide"
```

```txt
vm1 | CHANGED | rc=0 >>
NAME                   READY   STATUS    RESTARTS   AGE   IP          NODE
web-6d669fbd59-2sptk   1/1     Running   0          8s    10.42.1.2   vm2
web-6d669fbd59-7jq5z   1/1     Running   0          8s    10.42.0.6   vm1
web-6d669fbd59-k7m6g   1/1     Running   0          8s    10.42.0.7   vm1
web-6d669fbd59-t4t55   1/1     Running   0          8s    10.42.1.3   vm2
```

Look at the `NODE` column, k3s shared them between the `vm1` and the `vm2`. To
know what to do with a cluster, go to the [K8S workshop](../K8S/README.md).

You want a third VM into the cluster ? Add it into the `inventory.ini`, into
`[dev]` and `[agent]`, and launch the 2 playbooks again:

```shell
ansible-playbook dev.yml
ansible-playbook k3s.yml
```
