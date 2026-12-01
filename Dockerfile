# @Author: Jonathan Serna
# @Date:   2026-11-30 23:34:00
# Multi-stage production Dockerfile for Frank and Bang (Next.js 15 standalone + Node 22).
# Reads NEXT_PUBLIC_* variables from .env (or build args) into .env.production during
# build, strips private server-only keys (e.g. SUPABASE_SERVICE_ROLE_KEY), and boots
# the minimal standalone server with `node --env-file=.env.production server.js`.

FROM node:22-alpine AS deps
WORKDIR /app

RUN npm install -g pnpm@11.6.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM node:22-alpine AS builder
WORKDIR /app

RUN npm install -g pnpm@11.6.0
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ARG NEXT_PUBLIC_APP_URL=""
ARG NEXT_PUBLIC_SUPABASE_URL=""
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=""
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY=""
ENV NEXT_TELEMETRY_DISABLED=1
ENV DOCKER_BUILD=1

RUN : > .env.production \
 && if [ -f .env ]; then \
      tr -d '\r' < .env | grep -E '^NEXT_PUBLIC_[A-Za-z0-9_]+=' > .env.production || true; \
      rm -f .env; \
    fi \
 && for key in NEXT_PUBLIC_APP_URL NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY NEXT_PUBLIC_SUPABASE_ANON_KEY; do \
      eval "val=\$$key"; \
      if [ -n "$val" ]; then \
        grep -v -E "^${key}=" .env.production > .env.production.tmp || true; \
        mv .env.production.tmp .env.production; \
        printf '%s=%s\n' "$key" "$val" >> .env.production; \
      fi; \
    done \
 && mkdir -p public \
 && pnpm run build

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME="0.0.0.0"
ENV PORT=3000

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/.env.production ./.env.production

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/login').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "--env-file=.env.production", "server.js"]
