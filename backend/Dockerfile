# syntax=docker/dockerfile:1

# ---- deps: install all dependencies (incl. dev — prisma CLI + ts-node) ----
FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY prisma ./prisma
RUN npx prisma generate

# ---- build: compile TypeScript -> dist/src/main.js ----
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npx tsc -p tsconfig.build.json

# ---- runtime ----
FROM node:20-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json tsconfig.json ./
COPY prisma ./prisma
EXPOSE 4000
# prisma/seed.ts lives outside src/, so NestJS compiles to dist/src/main.js.
CMD ["node", "dist/src/main.js"]
