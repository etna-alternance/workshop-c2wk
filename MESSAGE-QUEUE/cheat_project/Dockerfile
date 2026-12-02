FROM node:26-alpine

WORKDIR /app

COPY package.json .

RUN npm i

COPY *.js ./

EXPOSE 8080
