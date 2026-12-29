terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "6.74.0"
    }
  }
}

provider "aws" {
  region                      = "us-east-1"
  access_key                  = "test"
  secret_key                  = "test"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true
  s3_use_path_style           = true

  endpoints {
    s3 = "http://localhost:4566"
  }
}

resource "aws_s3_bucket" "workshop" {
  bucket = "etna-workshop"
}

resource "aws_s3_object" "hello" {
  bucket  = aws_s3_bucket.workshop.id
  key     = "hello.txt"
  content = "hello from terraform"
}
