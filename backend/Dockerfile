# syntax=docker/dockerfile:1

# ---- deps: full install (dev deps needed for tsc) ----
FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate

# ---- build: compile TypeScript -> dist/ (src + prisma/seed) ----
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npx tsc -p tsconfig.build.json

# ---- prod-deps: production-only node_modules (prisma CLI is a prod dep,
#      needed at boot for `prisma migrate deploy`) ----
FROM node:20-bookworm-slim AS prod-deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev
COPY prisma ./prisma
RUN npx prisma generate

# ---- runtime: non-root, prod deps only ----
FROM node:20-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY prisma ./prisma
RUN chown -R node:node /app
USER node
EXPOSE 4000
# prisma/seed.ts lives outside src/, so the entrypoint compiles to dist/src/main.js.
CMD ["node", "dist/src/main.js"]
