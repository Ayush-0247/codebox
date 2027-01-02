# Node 20 reached end of life 2026-04-30; 24 is the current LTS (AUDIT-017).
FROM node:24-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY src/ ./src/

EXPOSE 3000

# API only queues jobs to Redis — no Docker or isolate needed
USER node

CMD ["node", "src/index.js"]
