FROM node:24-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY . .
ENV DATA_DIR=/data PORT=3000
VOLUME ["/data"]
EXPOSE 3000

CMD ["node", "server.js"]
