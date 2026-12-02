FROM golang:1.27-alpine AS build

RUN go install github.com/minio/minio@latest

FROM alpine:3.24

COPY --from=build /go/bin/minio /usr/bin/minio

ENTRYPOINT ["minio"]
