# Cheat sheet for Ansible & Vagrant

## Vagrant

### Preamble

Vagrant is an open source software for building and maintaining portable virtual
software development environments; for VirtualBox, Docker containers, etc.

It tries to simplify the software configuration management of virtualization in
order to increase development productivity.

In this workshop we will create 2 VMs that are based on `Ubuntu 26.04` from a 
configuration file, twisting the settings to adjust everything to our needs.

### Workshop

Initialize the Vagrant configuration creating the `Vagrantfile`

```shell
vagrant init
```

You will have a pretty file with a lot of text but keep your calm and let's
decrypt this long file !

>[!NOTE]
> The file is meant to be [Ruby](https://www.ruby-lang.org/en/) compatible, so
the syntax is affected, you have to write as you write a Ruby file, but don't
panic, it's very easy. 
>
>Here is a quick showdown of what you have to remember:
>
> - The `#` char is a comment caret (as Python do), so the rest of the line is
> pure text/no code.
> - Every config block my end with the `end` keyword to mark the end of block.
> - All non-boolean types must be between this char `"`

### Global configuration

Here are the first lines of the `Vagrantfile`, those are meant to define a
global behavior.

```ruby
# -*- mode: ruby -*-
# vi: set ft=ruby :

# All Vagrant configuration is done below. The "2" in Vagrant.configure
# configures the configuration version (we support older styles for
# backwards compatibility). Please don't change it unless you know what
# you're doing.
Vagrant.configure("2") do |config|
  # The most common configuration options are documented and commented below.
  # For a complete reference, please see the online documentation at
  # https://docs.vagrantup.com.

  # Every Vagrant development environment requires a box. You can search for
  # boxes at https://vagrantcloud.com/search.
  config.vm.box = "base"
```

Way too much text, let's remove the comments.

```ruby
Vagrant.configure("2") do |config|
  config.vm.box = "base"
```

Much more simple to read, so here the first line:
`Vagrant.configure("2") do |config|` is the main field where you're going to
write all the configurations (If you look at the end of the file you can see
the `end` keyword, closing config block)

This is which virtual machine are you going to use, not the provider but the
image that will be use `config.vm.box = "base"`, you can find whatever image you
want, tho for this tutorial we will use [`bento/ubuntu-26.04`](https://portal.cloud.hashicorp.com/vagrant/discover/bento/ubuntu-26.04)

So we can replace it by `config.vm.box = "bento/ubuntu-26.04"`, now all the
future VMs that you will create will automatically pick Ubuntu 26.04

>[!NOTE]
>Those `config` fields into the top level configuration are meant to reproduce
>them for each VM configuration, you also can customize the configuration for
>each VM defining each generic fields as the VM name instead of `config` 
>
>So you can configure a custom OS for `VMX` using `VMX.vm.box`

### Provider configuration

You can go down into the file where you are going to find this commented block:

```ruby
  # Provider-specific configuration so you can fine-tune various
  # backing providers for Vagrant. These expose provider-specific options.
  # Example for VirtualBox:
  #
  # config.vm.provider "virtualbox" do |vb|
  #   # Display the VirtualBox GUI when booting the machine
  #   vb.gui = true
  #
  #   # Customize the amount of memory on the VM:
  #   vb.memory = "1024"
  # end
  #
  # View the documentation for the provider you are using for more
  # information on available options.
```

Let's remove the comments and un-used parts:

```ruby
  config.vm.provider "virtualbox" do |vb|
    vb.gui = true
    vb.memory = "1024"
  end
```

So now, we are telling using the `config.vm.provider` the provider of our future
VMs, here `virtualbox`, you also can configure this part as you can if you use
a different provider. Or you can add another provider if you want to use
multiple instance of each.

In this file we can configure detail technical contraints like the maximum
memory usage, cpu, disk space...

Let's put here 2 cpus and 2048MB of memory.

```ruby
  config.vm.provider "virtualbox" do |vb|
    vb.gui = true

    vb.memory = "2048"
    vb.cpus = "2"
  end
```

### Virtual machine configuration

Now we can add our first VM configuration, it's pretty straight forward, we will
follow the `config` field at the top level to define a VM:

```ruby
  config.vm.define "vm1" do |vm1|
    # future config...
  end
```

You can choose another name, just keep in mind that it should be clear because
each configuration field use the vm object name.

Also, if you want to custom a non-vm parameter (like vm name in your provider),
you have to redefine the `provider` field into the VM scope to prevent any
override.

With this in mind, let's define 2 VMs, `vm1` and `vm2`, put a hostname as the
name of the vm and defined the ip to local range `192.168.50.XXX`.

```ruby
  config.vm.define "vm1" do |vm1|
    vm1.vm.hostname = "vm1"
    vm1.vm.network "private_network", ip: "192.168.50.10"
    
    vm1.vm.provider "virtualbox" do |vb|
      vb.name = "VM1"
    end
  end
  
  config.vm.define "vm2" do |vm2|
    vm2.vm.hostname = "vm2"
    vm2.vm.network "private_network", ip: "192.168.50.20"
    
    vm2.vm.provider "virtualbox" do |vb|
      vb.name = "VM2"
    end
  end
```

We've defined two VM: `vm1` at the ip `192.168.50.10` with the name into the
provider as `VM1` and `vm2` at the ip `192.168.50.20` with the name into the
provider as `VM2`.

>[!WARNING]
>Sometimes you have to add the range of hosts for VirtualBox.
>You may modify `/etc/vbox/networks.conf` file (using sudo) and add this:
>(base on this [guide](https://www.virtualbox.org/manual/ch06.html#network_hostonly))
>```txt
>* 10.0.0.0/8 192.168.0.0/16
>``` 

Now you can launch your Vagrant !

```shell
vagrant up
```

>[!NOTE]
>This part is optional but recommended 
>
>Put your data into a `.env` file and load it into your shell
>
>```shell
> cat > .env <<'EOF'
> BOX_NAME=bento/ubuntu-26.04
> 
> VM1_USERNAME=admin
> VM1_PASSWORD=password
> 
> VM2_USERNAME=admin
> VM2_PASSWORD=password
> EOF
>
> set -a; . ./.env; set +a
>```
>
> Launch the last line again into each new terminal, before any `vagrant`
> command.
>
>> You can modify as you want, if you need more or less env values !
>
> Now we can configure with environment values, useful for more complex
> architecture, in general networked ones.
>
>```ruby
>Vagrant.configure("2") do |config|
>  config.vm.box = ENV["BOX_NAME"]
>  
>  # Creates the user, sets its password, gives it sudo
>  # and allows SSH login with a password
>  create_user = <<-SHELL
>    id "$VM_USERNAME" &>/dev/null || useradd -m -s /bin/bash "$VM_USERNAME"
>    echo "$VM_USERNAME:$VM_PASSWORD" | chpasswd
>    usermod -aG sudo "$VM_USERNAME"
>    echo "PasswordAuthentication yes" > /etc/ssh/sshd_config.d/00-password.conf
>    systemctl restart ssh
>  SHELL
>  
>  config.vm.define "vm1" do |vm1|
>    vm1.vm.hostname = "vm1"
>    vm1.vm.network "private_network", ip: "192.168.50.10"
>  
>    vm1.vm.provider "virtualbox" do |vb|
>      vb.name = "VM1"
>    end
>  
>    vm1.vm.provision "shell",
>      env: { "VM_USERNAME" => ENV["VM1_USERNAME"], "VM_PASSWORD" => ENV["VM1_PASSWORD"] },
>      inline: create_user
>
>  end
>   
>  config.vm.define "vm2" do |vm2|
>    vm2.vm.hostname = "vm2"
>    vm2.vm.network "private_network", ip: "192.168.50.20"
>
>    vm2.vm.provider "virtualbox" do |vb|
>      vb.name = "VM2"
>    end
>  
>    vm2.vm.provision "shell",
>      env: { "VM_USERNAME" => ENV["VM2_USERNAME"], "VM_PASSWORD" => ENV["VM2_PASSWORD"] },
>      inline: create_user
> 
>  end
>end
>```
> This part seems difficult to understand, but we simply do a `provision`
> (basically executing commands into the vm), and we manually insert an ssh user
> to connect ourselves in.
> 
> We can do `ssh admin@192.168.50.10` with typing the password after to connect
> ourselves into the `vm1` and `ssh admin@192.168.50.20` for the `vm2`
> 

---
## Ansible

### Preamble

Ansible is an open-source software platform for remote configuring and managing
computers. It's a suite of software tools that enables infrastructure as code.

In this workshop we will see how set up a `k3s` cluster among 2 virtual
machines, a server and an agent. You will find various theoretical
terminology, know them will ease the learning of this technology.

### Workshop

Initialize the Ansible configuration creating the `ansible.cfg`.

```shell
ansible-config init --disabled > ansible.cfg
```

It's a really long long long file, but here you can find all the possible
configurations, it's well documented. We will come back into this file later to
adjust some settings.

#### Define a k3s roles

Now we will create a role using ansible galaxy:

```shell
ansible-galaxy role init roles/k3s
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
    └── k3s                 # this hierarchy represents a "role"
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

We will first focus into the `tasks` folder, and we will define first a global
`curl` installation be able to pull `k3s` from internet. So let's modify the
`main.yml`.

#### Define a global installation

Let's learn how can we define a simple installation step:

```yaml
#SPDX-License-Identifier: MIT-0
---
# tasks file for roles/k3s
- name: Install curl        # name of the task
  ansible.builtin.apt:      # use the builtin ansible package manager apt 
    name: curl              # name of the package desired 
    state: present          # the package state (here: present = must be installed)
    update_cache: true      # update the package manager cache (= apt update)
    cache_valid_time: 86400 # do not run the cache update if ran within the last X seconds
```

We've defined here a task to install `curl` following a rigid pattern to ensure
reliability.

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

#### Define our hosts

We can create now at the top project an `inventory.ini` file, let's fill it with
information:

```ini
[server]
vm1 ansible_host=192.168.50.10 ansible_ssh_private_key_file=.vagrant/machines/vm1/virtualbox/private_key

[agent]
vm2 ansible_host=192.168.50.20 ansible_ssh_private_key_file=.vagrant/machines/vm2/virtualbox/private_key

[k3s:children]
server
agent

[k3s:vars]
ansible_user=vagrant
```

I'm using the previous part of this workshop (the Vagrant part), so we're just
going to use the previous vm ips and also automatics generated vagrant ssh
private key file needed by ansible to connect itself into the vm.

The interesting part is we're defining the `k3s` role children (they are the
hosts); as you saw `[server]` is bind to `vm1` and `[agent]` is bind to `vm2`,
this part is going to be used but ansible to correctly identify them and launch
the corresponding tasks.

You now have to uncomment into the `ansible.cfg` file the line starting by 
`;inventory=` and add `inventory.ini` (or whatever is your inventory name)

Also uncomment `;host_key_checking=True` and put `False`, otherwise ansible
refuses to connect to a machine that your ssh has never seen, here our new vms.

>[!TIP]
>Use CTRL+F, it's a very large dense file

#### Main playbook

At the top of the project let's create a `playbook.yml` file and fill it with
our configuration, first the generic one

```yaml
---
- hosts: k3s
  become: true
  roles:
    - k3s
```

We defined here a host, here `k3s`, where loading the `k3s` role (ansible is 
going to look into `roles/k3s`) and we simply say any tasks are going to be run
with `sudo` using `become: true`.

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

You can check the syntax using this command:

```shell
ansible-playbook playbook.yml --syntax-check
```

#### Defining secrets

We are going to put our secrets and encrypts them with a password, this step is
super important, we never want to see clear password or any clear sensible data.
**NEVER**

Create a file `vars.yml` into `group_vars/k3s` to define vars and let's put out
`k3s_token`:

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

>[!NOTE]
>
>You may install this package but in general it's already into the core package.
>
>```shell
>ansible-galaxy collection install community.docker
>```

You can check if the vms are reachable from ansible point of view:

```shell
ansible k3s -m ping
```

And if it's reachable, just launch it !

```shell
ansible-playbook playbook.yml
```
