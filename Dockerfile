# Production single-container image for Altare free Docker hosting (linux/amd64).
# Preserves Node 22 + Express + PG 16 + Drizzle + Redis 7 + 2 WS hubs + Simulator + Relay + AI Worker + Push Worker.
FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json eslint.config.js vercel.json ./
COPY src ./src
COPY web ./web
COPY scripts ./scripts
COPY sql ./sql
RUN npm run build

FROM node:22-bookworm-slim AS runtime
ENV DEBIAN_FRONTEND=noninteractive \
    NODE_ENV=production \
    DATA_DIR=/data \
    PORT=8080 \
    TINI_SUBREAPER=1

RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends \
      curl \
      ca-certificates \
      gnupg \
      openssl \
      tini \
      redis-server \
      nginx \
      supervisor \
    && install -d -m 0755 /etc/apt/keyrings \
    && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /etc/apt/keyrings/postgresql.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/postgresql.gpg] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
    && apt-get update -qq \
    && apt-get install -y -qq --no-install-recommends postgresql-16 postgresql-client-16 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -m -s /usr/sbin/nologin krik

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/sql ./sql
COPY deploy/altare/nginx.conf /etc/nginx/nginx.conf
COPY deploy/altare/supervisord.conf /etc/supervisor/conf.d/krik.conf
COPY deploy/altare/entrypoint.sh /usr/local/bin/krik-entrypoint.sh
COPY deploy/altare/run-service.sh /usr/local/bin/krik-run-service.sh
COPY deploy/altare/backup-loop.sh /usr/local/bin/krik-backup-loop.sh

RUN chmod +x /usr/local/bin/krik-entrypoint.sh /usr/local/bin/krik-run-service.sh /usr/local/bin/krik-backup-loop.sh \
    && mkdir -p /app/.local /data /var/run/postgresql \
    && chown -R krik:krik /app/.local \
    && chown -R postgres:postgres /var/run/postgresql \
    && rm -f /etc/nginx/sites-enabled/default

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD sh -c 'h="${PUBLIC_ORIGIN#https://}"; curl -fsS -H "Host: ${h:-127.0.0.1:8080}" http://127.0.0.1:8080/api/health || exit 1'

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/krik-entrypoint.sh"]
