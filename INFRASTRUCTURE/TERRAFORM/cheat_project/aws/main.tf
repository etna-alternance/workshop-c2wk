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

resource "aws_s3_object" "hello" {
  bucket  = aws_s3_bucket.workshop.id
  key     = "hello.txt"
  content = "hello from terraform"
}
