# AI Finance Tracker — single-container image.
# Stage 1 builds the React frontend; stage 2 runs the Express API and
# serves the built frontend from the same origin (no CORS needed).
# MySQL runs as a separate service (see docker-compose.yml).

# ---------- Stage 1: build frontend ----------
FROM node:20-alpine AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# Same-origin API in production; client.js defaults to /api off-localhost.
RUN npm run build

# ---------- Stage 2: backend runtime ----------
FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY backend/ ./
COPY --from=frontend-build /build/frontend/dist ./public

# Run as the unprivileged node user.
USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5000/api/health || exit 1

CMD ["node", "server.js"]
