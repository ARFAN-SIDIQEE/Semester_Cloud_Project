# Multi-stage production Dockerfile for MenuCloud Full-Stack Application
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json bun.lock* package-lock.json* ./
RUN npm ci --include=dev || npm install

COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

RUN addgroup -S menucloud && adduser -S menucloud -G menucloud

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/backend ./backend
COPY --from=builder /app/tsconfig.json ./tsconfig.json

RUN mkdir -p /app/.data && chown -R menucloud:menucloud /app

USER menucloud
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health/ready || exit 1

CMD ["npx", "tsx", "server.ts"]
