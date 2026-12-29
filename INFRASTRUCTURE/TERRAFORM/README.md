# Cheat sheet for Terraform

## Terraform

### Preamble

Terraform is an infrastructure as code software tool created by HashiCorp. We
describe the infrastructure that we want into text files, written in their own
language (HCL), and Terraform creates it, changes it and destroys it for us.

It's the cloud counterpart of Vagrant: Vagrant creates VMs on our machine to
develop, Terraform creates real infrastructure (servers, databases, buckets,
DNS...) by calling the API of a provider (AWS, Azure, Google Cloud, Docker...).
It shows us what it's going to do before doing it (`plan`), does it (`apply`),
and keeps the list of everything it created into a state file.

Without it, an infrastructure is a pile of clicks in a web console or of
scripts: nobody knows exactly what exists, nobody can build it again the same
way, and a mistake stays invisible until it hurts. With Terraform the files are
the description, `plan` shows the difference before anything is touched, and
the same files create everything again. The price is a state file to protect,
and one more language to learn. For one container on your machine, a `docker run`
is enough.

In this workshop we will start in local with the Docker provider: launch an
`nginx` container on the port `8130`, change it, and destroy
everything, without typing a single `docker` command.

>[!NOTE]
>In 2023 HashiCorp left its open source license for the BSL, and the community
>forked Terraform into [OpenTofu](https://opentofu.org/), run by the Linux
>Foundation. Same `.tf` files, same providers, the command is `tofu` instead
>of `terraform` (`tofu init`, `tofu plan`...), the rest of this workshop works
>as it is.
>
>See more here: https://opentofu.org/faq/

### Workshop

>[!NOTE]
>Terraform is a single binary, you can find how to install it on the
>[install page](https://developer.hashicorp.com/terraform/install). We don't
>need it on our machine, on Linux the official Docker image with an alias does
>the job, it only lives into your current terminal:
>```shell
>alias terraform='docker run --rm -it -u "$(id -u):$(id -g)" --group-add "$(stat -c %g /var/run/docker.sock)" -e HOME=/tmp -v "$PWD":"$PWD" -w "$PWD" -v /var/run/docker.sock:/var/run/docker.sock --network host hashicorp/terraform:1.17.2'
>```

Let's create a `docker` folder for this first part and initialize Terraform
into it:

```shell
mkdir docker
cd docker
terraform init
```

```txt
Terraform initialized in an empty directory!

The directory has no Terraform configuration files. You may begin working
with Terraform immediately by creating Terraform configuration files.
```

Terraform reads every `.tf` file of the folder where we are, and here there is
none, so let's find one.

#### Provider configuration

Terraform knows nothing about Docker or AWS, everything goes through a
provider: a plugin that talks to the API of a service. They are listed into the
[Terraform Registry](https://registry.terraform.io/), and for Docker the one
used by the official tutorials is
[`kreuzwerker/docker`](https://registry.terraform.io/providers/kreuzwerker/docker/latest).
If you look into the `Example usage` part of its
[README](https://github.com/kreuzwerker/terraform-provider-docker#example-usage)
you can see:

```hcl
terraform {
  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "4.7.0"
    }
  }
}

provider "docker" {
}

resource "docker_image" "nginx" {
  name         = "nginx:latest"
  keep_locally = true
}

resource "docker_container" "nginx" {
  name  = "nginx"
  image = docker_image.nginx.image_id

  ports {
    external = 8080
    internal = 80
  }
}
```

The page gives more than that, a lot of comments (each one says the `docker`
command that the block replaces), a `docker_service` for Docker Swarm that we
don't need, and a second `source` line for the OpenTofu registry. Let's remove
all of it, and here the first block: `terraform` lists the providers that we
need, here `docker`, downloaded from `kreuzwerker/docker` in the version
`4.7.0`. Keep the version pinned, a new version of a provider can
change the behavior of your files.

`provider "docker" {}` is the configuration of the provider, empty here: by
default it talks to the Docker of your machine.

Then each `resource` is a thing that Terraform will create, with 2 names: the
type, here `docker_image` (= `docker pull`), and our own name, here `nginx`,
that we use to refer to it. `keep_locally = true` tells to not remove the image
from your machine when we destroy everything.

The interesting part is `image = docker_image.nginx.image_id`: the container
uses a value of the image resource, so Terraform knows by itself that it must
pull the image first and create the container after.

Let's put our values: an image with a fixed version instead of `latest`, a
name, and the port `8130`. At the top of the `docker` folder let's create a
`main.tf` file and fill it with:

```hcl
# main.tf
terraform {
  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "4.7.0"
    }
  }
}

provider "docker" {
}

resource "docker_image" "nginx" {
  name         = "nginx:1.31-alpine"
  keep_locally = true
}

resource "docker_container" "nginx" {
  name  = "tf-nginx"
  image = docker_image.nginx.image_id

  ports {
    internal = 80
    external = 8130
  }
}
```

>[!TIP]
>Don't lose time aligning the `=`, `terraform fmt` does it for you.

#### Download the provider

Our first `terraform init` was into an empty folder, and now our file asks for
a provider that is not downloaded yet, so let's `init` again:

```shell
terraform init
```

```txt
Initializing the backend...

Initializing provider plugins...
- Finding kreuzwerker/docker versions matching "4.7.0"...
- Installing kreuzwerker/docker v4.7.0...
- Installed kreuzwerker/docker v4.7.0 (self-signed, key ID 0DCE698927DAF8EC)

Terraform has been successfully initialized!
```

>[!WARNING]
>Each time you add a provider, `init` again, otherwise `terraform plan` fails
>with `Error: Inconsistent dependency lock file`.

It created a `.terraform` folder with the provider inside (a program,
downloaded for your system, that Terraform talks to) and a
`.terraform.lock.hcl` file with the exact version of each provider and its
hashes. This one goes into git: it's the same idea as a `package-lock.json`,
everybody who clones the project downloads exactly the same provider.

#### Plan

Now we can ask Terraform what it would do:

```shell
terraform plan
```

```txt
Terraform used the selected providers to generate the following execution
plan. Resource actions are indicated with the following symbols:
  + create

Terraform will perform the following actions:

  # docker_container.nginx will be created
  + resource "docker_container" "nginx" {
      ...
      + id                                          = (known after apply)
      ...
      + name                                        = "tf-nginx"
      ...

      + ports {
          + external = 8130
          + internal = 80
          + ip       = "0.0.0.0"
          + protocol = "tcp"
        }
    }

  # docker_image.nginx will be created
  + resource "docker_image" "nginx" {
      + id           = (known after apply)
      + image_id     = (known after apply)
      + keep_locally = true
      + name         = "nginx:1.31-alpine"
      + repo_digest  = (known after apply)
    }

Plan: 2 to add, 0 to change, 0 to destroy.
```

Nothing is created yet, it's only what Terraform is going to do. The `+` means
"will be created", and we find our values (`tf-nginx`, `8130`) among all the
default ones of a container. `(known after apply)` is a value that only Docker
can give, like the `id` of the container. The last line is the summary, read
it every time before going further.

#### Apply

Now you can create your container !

```shell
terraform apply
```

Terraform shows the plan again and asks for a confirmation, type `yes`:

```txt
Plan: 2 to add, 0 to change, 0 to destroy.

Do you want to perform these actions?
  Terraform will perform the actions described above.
  Only 'yes' will be accepted to approve.

  Enter a value: yes

docker_image.nginx: Creating...
docker_image.nginx: Creation complete after 6s [id=sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31aenginx:1.31-alpine]
docker_container.nginx: Creating...
docker_container.nginx: Creation complete after 2s [id=a80012da32d7d1c5653b75967c1d8001e22edd37ea79381c2fbdff893dc9e86d]

Apply complete! Resources: 2 added, 0 changed, 0 destroyed.
```

The image first, the container after, like we said. Let's check:

```shell
curl http://localhost:8130
```

```txt
<!DOCTYPE html>
<html>
<head>
<title>Welcome to nginx!</title>
```

And if you ask for a plan again:

```shell
terraform plan
```

```txt
No changes. Your infrastructure matches the configuration.
```

Terraform compared our file with what exists, and it's the same, so it has
nothing to do. You can launch `apply` 10 times, it creates the container once.

#### The state

How does Terraform know that `tf-nginx` is its container ? Look into the
folder, a new file is here, `terraform.tfstate`. It's a JSON file with
everything that Terraform created, and we can read it with:

```shell
terraform state list
```

```txt
docker_container.nginx
docker_image.nginx
```

`terraform state show docker_container.nginx` prints every attribute of the
container, it's a long list.

The state holds every value in clear, passwords and keys included, so it is
**NEVER** committed. At the top of the project (next to the `docker` folder),
let's create a `.gitignore` file:

```txt
# .gitignore
.terraform/
*.tfstate
*.tfstate.*
```

>[!NOTE]
>In a team the state is not on someone's laptop, it's stored into a backend (a
>bucket, HCP Terraform...) that everybody shares. We will not overexplain
>this part, the local file is enough to learn.
>
>See more here: https://developer.hashicorp.com/terraform/language/backend

#### Change the port

Let's say that the port `8130` doesn't suit us anymore, change
`external = 8130` to `external = 8131` into the `main.tf` and plan:

```shell
terraform plan
```

The output is long again, here the important lines:

```txt
Terraform used the selected providers to generate the following execution
plan. Resource actions are indicated with the following symbols:
-/+ destroy and then create replacement

Terraform will perform the following actions:

  # docker_container.nginx must be replaced
-/+ resource "docker_container" "nginx" {
      ...
      ~ hostname                                    = "a80012da32d7" -> (known after apply)
      ~ id                                          = "a80012da32d7d1c5653b75967c1d8001e22edd37ea79381c2fbdff893dc9e86d" -> (known after apply)
      ...
        name                                        = "tf-nginx"
      ...
      - working_dir                                 = "/" -> null
        # (20 unchanged attributes hidden)

      ~ ports {
          ~ external = 8130 -> 8131 # forces replacement
            # (3 unchanged attributes hidden)
        }
    }

Plan: 1 to add, 0 to change, 1 to destroy.
```

This time we have all the symbols, let's decrypt them: `~` is a value that
changes (old `->` new), `-` a value that disappears, and `-/+` on the
resource means "destroy and then create". The reason is written at the end of
the line: `# forces replacement`, the port of a Docker container can't be
changed while it runs, so Terraform removes it and creates a new one. The
image doesn't move, it's not into the plan.

This step is super important on a real infrastructure: "must be replaced" on a
database means a new empty database. Always read the plan.

```shell
terraform apply
```

```txt
docker_container.nginx: Destroying... [id=a80012da32d7d1c5653b75967c1d8001e22edd37ea79381c2fbdff893dc9e86d]
docker_container.nginx: Destruction complete after 1s
docker_container.nginx: Creating...
docker_container.nginx: Creation complete after 1s [id=80e7b341f9c4e16cd86fe70588cc8e87ccd353274ec3c8a29288329dd3639d78]

Apply complete! Resources: 1 added, 0 changed, 1 destroyed.
```

Same page, on the new port:

```shell
curl http://localhost:8131
```

#### Destroy

Everything that Terraform created, Terraform can remove it:

```shell
terraform destroy
```

```txt
Plan: 0 to add, 0 to change, 2 to destroy.

...

Do you really want to destroy all resources?
  Terraform will destroy all your managed infrastructure, as shown above.
  There is no undo. Only 'yes' will be accepted to confirm.

  Enter a value: yes

docker_container.nginx: Destroying... [id=80e7b341f9c4e16cd86fe70588cc8e87ccd353274ec3c8a29288329dd3639d78]
docker_container.nginx: Destruction complete after 0s
docker_image.nginx: Destroying... [id=sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31aenginx:1.31-alpine]
docker_image.nginx: Destruction complete after 0s

Destroy complete! Resources: 2 destroyed.
```

The container first, the image after, the opposite order of the creation.
Our container is gone from `docker ps`, and `terraform state list` gives
nothing.

---
## Terraform with AWS

### Preamble

[AWS](https://aws.amazon.com/) (Amazon Web Services) is the biggest cloud
provider, and Terraform is the usual way to create things on it. But to use it
you need an account, a credit card, and every mistake costs money.

To learn, we use an emulator: a program on our machine that answers like the
AWS API. The most known one is LocalStack, tho its image needs an account and
an auth token now (it stops right away with `No credentials were found in the
environment`, see
[their announcement](https://blog.localstack.cloud/localstack-single-image-next-steps/)).

So we will use [Moto](https://github.com/getmoto/moto), an open source AWS
mock, free and without any account.

The same files that create a bucket on Moto create it on the real AWS, only the
`provider` block changes. Without an emulator, the only way to really run our
code was to create real things, so Terraform also has its own tests, that we use
at the end of this part.

In this workshop we will create an S3 bucket (S3 is the file storage of AWS, a
bucket is like a big folder with a name) with a file into it on Moto, check
it with `curl`, and then test our code with no emulator at all, thanks to the
mocked providers of `terraform test`.

### Workshop

I'm using the previous part of this workshop, same commands, so let's create
an `aws` folder next to the `docker` one:

```shell
cd ..
mkdir aws
cd aws
```

#### Launch the emulator

Let's look into the [Moto documentation](https://docs.getmoto.org/en/latest/docs/server_mode.html),
the `Run using Docker` part gives the command:

>```shell
>docker run --rm -p 5000:5000 --name moto motoserver/moto:latest
>```
>
>https://docs.getmoto.org/en/latest/docs/server_mode.html#run-using-docker

Let's write the same thing into a `compose.yml` file, with a fixed version and
the port `4566` on our side (the one of LocalStack, a habit for AWS emulators),
opened only for our machine (`127.0.0.1`):

```yaml
# compose.yml
services:
  moto:
    image: motoserver/moto:5.2.6
    ports:
      - "127.0.0.1:4566:5000"
```

```shell
docker compose up -d
```

You can check if Moto is alive, it answers like S3, in XML (if you have a
`Connection reset by peer`, it's still starting, try again):

```shell
curl http://localhost:4566
```

```txt
<?xml version="1.0" encoding="utf-8"?>
<ListAllMyBucketsResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Buckets/><Owner><DisplayName>webfile</DisplayName><ID>bcaf1ffd86f41161ca5fb16fd081034f</ID></Owner></ListAllMyBucketsResult>
```

`<Buckets/>`, no bucket for now.

#### Provider configuration

Now we need to tell the AWS provider to call Moto instead of AWS. Let's look
into the guide of the AWS provider about
[custom endpoints](https://registry.terraform.io/providers/hashicorp/aws/latest/docs/guides/custom-service-endpoints),
at the bottom there is an example for LocalStack, and it's the same for Moto:

>```hcl
>provider "aws" {
>  access_key                  = "mock_access_key"
>  region                      = "us-east-1"
>  s3_use_path_style           = true
>  secret_key                  = "mock_secret_key"
>  skip_credentials_validation = true
>  skip_metadata_api_check     = true
>  skip_requesting_account_id  = true
>
>  endpoints {
>    apigateway     = "http://localhost:4566"
>```
>
>https://registry.terraform.io/providers/hashicorp/aws/latest/docs/guides/custom-service-endpoints#localstack

The `endpoints` block is the address of each AWS service, we only need S3 on
our `4566`. The keys sign our requests, and Moto accepts any key, so let's put
`test` and `test`. Let's create a `main.tf` with the provider (pinned like
before) and a bucket:

```hcl
# main.tf
terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "6.74.0"
    }
  }
}

provider "aws" {
  region                      = "us-east-1" # a region is mandatory, even a fake one
  access_key                  = "test"      # fake keys, Moto accepts anything
  secret_key                  = "test"
  skip_credentials_validation = true # don't check the keys with AWS
  skip_metadata_api_check     = true # don't look for keys on an AWS machine (EC2)
  skip_requesting_account_id  = true # don't ask AWS who we are
  s3_use_path_style           = true # localhost:4566/bucket, not bucket.localhost:4566

  endpoints {
    s3 = "http://localhost:4566" # send the S3 calls to Moto
  }
}

resource "aws_s3_bucket" "workshop" {
  bucket = "etna-workshop"
}
```

>[!WARNING]
>The Moto documentation has its own Terraform example, tho it's a bit old: its
>`s3_force_path_style` is now `s3_use_path_style`, the old name gives
>`Unsupported argument`. And without the two keys you will have
>`No valid credential sources found`.

>[!WARNING]
>Fake keys into the file, **ONLY IN LOCAL STATE**. Real AWS keys come from
>your environment or `~/.aws`, never from a `.tf` file.

If you have already used the `aws` CLI on your machine, Terraform could have
found your real keys there, that's why we always set the keys and the
endpoints when we play with an emulator.

A new provider, so `init`:

```shell
terraform init
```

>[!NOTE]
>The AWS provider is a big one (around 800MB into `.terraform`), the download
>takes a moment.

#### Create the bucket

```shell
terraform plan
```

```txt
Plan: 1 to add, 0 to change, 0 to destroy.
```

Same reading as before, one bucket to create. And if it's good, just launch it !

```shell
terraform apply
```

```txt
aws_s3_bucket.workshop: Creating...
aws_s3_bucket.workshop: Creation complete after 0s [id=etna-workshop]

Apply complete! Resources: 1 added, 0 changed, 0 destroyed.
```

Let's ask Moto:

```shell
curl http://localhost:4566
```

```txt
<?xml version="1.0" encoding="utf-8"?>
<ListAllMyBucketsResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Buckets><Bucket><Name>etna-workshop</Name><CreationDate>2026-12-01T12:56:27.000Z</CreationDate></Bucket></Buckets><Owner><DisplayName>webfile</DisplayName><ID>bcaf1ffd86f41161ca5fb16fd081034f</ID></Owner></ListAllMyBucketsResult>
```

Our `etna-workshop` bucket is here. With a real account, it's the same file
without the fake keys and the `endpoints`, and the bucket is on AWS (with
another name, the name of a bucket is unique in the whole world).

#### Put a file into it

A file into a bucket is an `aws_s3_object`, let's add it at the end of the
`main.tf`:

```hcl
resource "aws_s3_object" "hello" {
  bucket  = aws_s3_bucket.workshop.id
  key     = "hello.txt"
  content = "hello from terraform"
}
```

`key` is the name of the file into the bucket, `content` what is into it, and
`bucket` uses the bucket resource, so like before Terraform creates the bucket
first.

```shell
terraform apply
```

```txt
aws_s3_object.hello: Creating...
aws_s3_object.hello: Creation complete after 0s [id=etna-workshop/hello.txt]

Apply complete! Resources: 1 added, 0 changed, 0 destroyed.
```

We can list the content of the bucket:

```shell
curl http://localhost:4566/etna-workshop
```

```txt
<?xml version="1.0" encoding="utf-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><IsTruncated>false</IsTruncated><Contents><Key>hello.txt</Key><LastModified>2026-12-01T12:56:27.000Z</LastModified><ETag>"67802714af98a093203a63d8f3b8eed7"</ETag><Size>20</Size><StorageClass>STANDARD</StorageClass><Owner><DisplayName>webfile</DisplayName><ID>75aa57f09aa0c8caeab4f8c24e99d10f8e7faeebf76c078efc7c6caea54ba06a</ID></Owner></Contents><Name>etna-workshop</Name><MaxKeys>1000</MaxKeys></ListBucketResult>
```

`hello.txt`, `20` bytes. Reading the file itself needs a request signed with
keys (that's the job of the `aws` CLI, with `--endpoint-url` to reach Moto),
a plain `curl` gets a `403`, like on AWS.

We don't need Moto anymore, let's destroy our bucket and stop it:

```shell
terraform destroy
docker compose down -v
```

#### Test with a mocked provider

Moto is stopped, and we still want to check our code. Terraform has its own
tests, with the `terraform test` command, and they can replace a provider by a
fake one:

>Terraform lets you mock providers, resources, and data sources for your tests.
>
>https://developer.hashicorp.com/terraform/language/tests/mocking

Mocks exist since Terraform `1.7.0`. Test files end with `.tftest.hcl`, so at
the top of the `aws` folder let's create a `bucket.tftest.hcl` that checks the
name of our file, and let's put a wrong name on purpose:

```hcl
# bucket.tftest.hcl
mock_provider "aws" {}

run "hello_file" {
  assert {
    condition     = aws_s3_object.hello.key == "hello.md"
    error_message = "the file must be named hello.md"
  }
}
```

`mock_provider "aws" {}` replaces our AWS provider by a fake one: no keys, no
endpoint, nothing goes out of your machine.

A `run` is one test. By default it does a real `apply` of our `main.tf` (into a
temporary state, our `terraform.tfstate` is not touched) and destroys
everything at the end.

The `assert` is the `condition` that must be true after the `apply`, and the
message to print if it's not.

```shell
terraform test
```

```txt
bucket.tftest.hcl... in progress
  run "hello_file"... fail

Error: Test assertion failed

  on bucket.tftest.hcl line 6, in run "hello_file":
   6:     condition     = aws_s3_object.hello.key == "hello.md"
    ├────────────────
    │ Diff:
    │ --- actual
    │ +++ expected
    │ - "hello.txt"
    │ + "hello.md"


the file must be named hello.md
bucket.tftest.hcl... tearing down
bucket.tftest.hcl... fail

Failure! 0 passed, 1 failed.
```

The test fails and the `Diff` tells why: our `main.tf` says `hello.txt`
(`actual`), our test expects `hello.md` (`expected`).

Let's fix the test with the right name:

```hcl
# bucket.tftest.hcl
mock_provider "aws" {}

run "hello_file" {
  assert {
    condition     = aws_s3_object.hello.key == "hello.txt"
    error_message = "the file must be named hello.txt"
  }
}
```

And launch it again !

```shell
terraform test
```

```txt
bucket.tftest.hcl... in progress
  run "hello_file"... pass
bucket.tftest.hcl... tearing down
bucket.tftest.hcl... pass

Success! 1 passed, 0 failed.
```
