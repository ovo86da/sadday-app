# =============================================================================
# Dockerfile — Frontend (React + Vite)
# Multi-stage: build con Node/pnpm → servir con Nginx
# =============================================================================

# ── Stage 1: build ──────────────────────────────────────────────────────────
FROM node:22-alpine3.23 AS builder

RUN corepack enable

WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

# ── Stage 2: serve ──────────────────────────────────────────────────────────
FROM nginx:stable-alpine3.23

# Parches de Alpine que la imagen de nginx aún no trae. Sin esto, cada CVE de
# un paquete del sistema bloquea el deploy hasta que nginx publica imagen nueva
# (2026-12: brotli-libs, CVE-2026-111497, CRITICAL en el gate de Trivy).
RUN apk upgrade --no-cache

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
