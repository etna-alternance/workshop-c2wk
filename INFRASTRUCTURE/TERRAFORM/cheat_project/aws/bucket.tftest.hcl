mock_provider "aws" {}

run "hello_file" {
  assert {
    condition     = aws_s3_object.hello.key == "hello.txt"
    error_message = "the file must be named hello.txt"
  }
}
