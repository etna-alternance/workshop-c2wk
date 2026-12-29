# Dockerfile
FROM node:26-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY db.js server.js ./
COPY public ./public

EXPOSE 8080

CMD ["node", "server.js"]
