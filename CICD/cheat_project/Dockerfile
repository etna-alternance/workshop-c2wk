FROM node:26-alpine

WORKDIR /app

COPY package.json .

RUN npm i

COPY server.js sum.js ./

EXPOSE 8080

CMD ["node", "server.js"]
