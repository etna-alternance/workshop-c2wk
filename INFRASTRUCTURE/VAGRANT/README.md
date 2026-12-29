# Cheat sheet for Vagrant

## Vagrant

### Preamble

Vagrant is an open source software for building and maintaining portable virtual
software development environments; for VirtualBox, Docker containers, etc.

It tries to simplify the software configuration management of virtualization in
order to increase development productivity.

Without it, creating a VM is a pile of clicks into VirtualBox: download the ISO,
go through the installer, configure the network, and do it again for the next
one. With Vagrant the VM is described into one text file: everybody who has the
file gets the same VM with one command, and when we break it, we throw it away
and get a new one. The price is the memory and the disk that each VM takes on
our machine.

In this workshop we will create 2 VMs that are based on `Ubuntu 26.04` from a 
configuration file, twisting the settings to adjust everything to our needs. We
will use them again into the [Ansible workshop](../ANSIBLE/README.md) to install
things on them.

### Workshop

Initialize the Vagrant configuration creating the `Vagrantfile`

```shell
mkdir vagrant
cd vagrant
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
>The first time, Vagrant downloads the box. Then `Waiting for machine to boot`
>takes around 2 minutes for each VM: this Ubuntu waits for all its network cards
>when it starts. It's not stuck, so don't stop it.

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

### Connect to our VMs

You can check if the VMs are running using this command:

```shell
vagrant status
```

```txt
Current machine states:

vm1                       running (virtualbox)
vm2                       running (virtualbox)
```

Vagrant made a user `vagrant` with its own ssh key into each VM, so we don't
have any password to type to enter into the `vm1`:

```shell
vagrant ssh vm1
```

We are into the VM now, let's check that it can reach the `vm2` with the ip that
we've defined:

```shell
ping -c 1 192.168.50.20
```

```txt
PING 192.168.50.20 (192.168.50.20) 56(84) bytes of data.
64 bytes from 192.168.50.20: icmp_seq=1 ttl=64 time=0.880 ms

--- 192.168.50.20 ping statistics ---
1 packets transmitted, 1 received, 0% packet loss, time 0ms
rtt min/avg/max/mdev = 0.880/0.880/0.880/0.000 ms
```

Launch `exit` to come back on your machine.

### Break it and start again

This is the interesting part of Vagrant: a VM is not precious anymore. Let's
delete the `vm2`, with everything that is inside, and create it again:

```shell
vagrant destroy -f vm2
vagrant up vm2
```

We get exactly the same VM as before, since everything is described into the
`Vagrantfile`. So you can try whatever you want into it, even a bad `rm -rf` !

When you don't use them, stop the VMs to get your memory back, `vagrant up` will
start them again with their files:

```shell
vagrant halt
```
