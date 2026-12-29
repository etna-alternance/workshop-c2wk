FROM node:26-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY users.proto users.js server.js ./

CMD ["node", "server.js"]
