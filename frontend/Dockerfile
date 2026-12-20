# syntax=docker/dockerfile:1

# ---- build -------------------------------------------------------------------
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# The dev-only mock API can never be enabled in a production build.
ENV VITE_MOCK_API=false
RUN npm run build

# ---- serve -------------------------------------------------------------------
FROM nginx:1.29-alpine
# Upstream for /api (override at runtime). The resolver lets nginx start even when the
# backend container isn't up yet; 127.0.0.11 is Docker's embedded DNS.
ENV BACKEND_URL=http://backend:3000 \
    NGINX_RESOLVER=127.0.0.11
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz >/dev/null || exit 1
