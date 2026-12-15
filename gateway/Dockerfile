# syntax=docker/dockerfile:1
# Multi-stage, Alpine => small image + low RAM idle for a shared t3/t2.micro EC2.
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY app.js server.js ./
COPY config ./config
COPY docs ./docs
COPY middleware ./middleware
COPY routes ./routes
COPY services ./services
COPY utils ./utils
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/ || exit 1
CMD ["node", "server.js"]
