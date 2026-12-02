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

variable "port" {
  type    = number
  default = 8130
}

resource "docker_image" "nginx" {
  name         = "nginx:1.31-alpine"
  keep_locally = true
}

resource "docker_container" "nginx" {
  count = 3

  name  = "tf-nginx-${count.index}"
  image = docker_image.nginx.image_id

  ports {
    internal = 80
    external = var.port + count.index
  }
}

output "urls" {
  value = [for c in docker_container.nginx : "http://localhost:${c.ports[0].external}"]
}
