#!/bin/sh
set -eu

DATA="${DATA_DIR:-/data}"
echo "BOOT_ID: $(id)"
IS_ROOT=0
if [ "$(id -u)" = "0" ]; then IS_ROOT=1; fi
mkdir -p "$DATA/postgres" "$DATA/redis" "$DATA/backups" "$DATA/logs" /tmp/pgsock /tmp/nginx-body /tmp/nginx-proxy /tmp/nginx-fastcgi /tmp/nginx-uwsgi /tmp/nginx-scgi
if [ "$IS_ROOT" = "1" ]; then
  chown postgres:postgres "$DATA/postgres" "$DATA/backups" /tmp/pgsock 2>/dev/null || true
  chown krik:krik "$DATA/logs" /app/.local 2>/dev/null || true
fi
chmod 700 "$DATA/postgres" "$DATA/backups" /tmp/pgsock
chmod 750 "$DATA/logs"

as_pg() {
  if [ "$IS_ROOT" = "1" ]; then
    su -s /bin/sh postgres -c "$1"
  else
    sh -c "$1"
  fi
}

# Generate durable secrets once inside /data so restarts/redeploys never rotate JWT/DB/Redis/VAPID keys.
if [ ! -f "$DATA/secrets.env" ]; then
  umask 077
  pg_super_pw="$(openssl rand -hex 24)"
  pg_owner_pw="$(openssl rand -hex 24)"
  pg_app_pw="$(openssl rand -hex 24)"
  redis_pw="$(openssl rand -hex 24)"
  jwt_hex="$(openssl rand -hex 32)"
  push_hex="$(openssl rand -hex 32)"
  vapid_lines="$(node -e "import('web-push').then(w => { const k = w.default ? w.default.generateVAPIDKeys() : w.generateVAPIDKeys(); console.log('VAPID_PUBLIC_KEY=' + k.publicKey + '\nVAPID_PRIVATE_KEY=' + k.privateKey); })")"
  cat >"$DATA/secrets.env" <<EOF
PG_SUPER_PW=$pg_super_pw
PG_OWNER_PW=$pg_owner_pw
PG_APP_PW=$pg_app_pw
REDIS_PW=$redis_pw
MIGRATION_DATABASE_URL=postgresql://krikowner:$pg_owner_pw@127.0.0.1:5432/krik
DATABASE_URL=postgresql://krikapp:$pg_app_pw@127.0.0.1:5432/krik
REDIS_URL=redis://:$redis_pw@127.0.0.1:6379
JWT_SECRET_HEX=$jwt_hex
PUSH_STORAGE_HEX=$push_hex
VAPID_CONTACT=mailto:ops@krikbuzz-live.invalid
$vapid_lines
EOF
fi

if [ "$IS_ROOT" = "1" ]; then
  chown root:krik "$DATA/secrets.env" 2>/dev/null || true
  chmod 640 "$DATA/secrets.env"
else
  chmod 600 "$DATA/secrets.env"
fi
set -a
. "$DATA/secrets.env"
set +a

# Backfill PG_SUPER_PW if secrets.env was created by an earlier boot image
if [ -z "${PG_SUPER_PW:-}" ]; then
  PG_SUPER_PW="$(openssl rand -hex 24)"
  printf '\nPG_SUPER_PW=%s\n' "$PG_SUPER_PW" >>"$DATA/secrets.env"
fi

# Always write runtime postgresql.conf & scram-sha-256 pg_hba.conf (works under root, non-root, and userns)
cat >"$DATA/postgres/postgresql.conf" <<'EOF'
listen_addresses = '127.0.0.1'
port = 5432
unix_socket_directories = '/tmp/pgsock'
max_connections = 60
shared_buffers = 256MB
work_mem = 4MB
effective_cache_size = 768MB
wal_level = replica
max_wal_size = 512MB
min_wal_size = 80MB
log_destination = 'stderr'
logging_collector = off
EOF
cat >"$DATA/postgres/pg_hba.conf" <<'EOF'
local   all   all                     scram-sha-256
host    all   all       127.0.0.1/32  scram-sha-256
host    all   all       ::1/128       scram-sha-256
EOF
if [ "$IS_ROOT" = "1" ]; then
  chown postgres:postgres "$DATA/postgres/postgresql.conf" "$DATA/postgres/pg_hba.conf" 2>/dev/null || true
fi
chmod 600 "$DATA/postgres/postgresql.conf" "$DATA/postgres/pg_hba.conf"

# Initialize PostgreSQL 16 cluster under /data/postgres once (SCRAM-SHA-256 everywhere)
if [ ! -f "$DATA/postgres/PG_VERSION" ]; then
  pwfile="$(mktemp)"
  printf '%s' "$PG_SUPER_PW" >"$pwfile"
  chmod 600 "$pwfile"
  if [ "$IS_ROOT" = "1" ]; then chown postgres:postgres "$pwfile" 2>/dev/null || true; fi
  as_pg "/usr/lib/postgresql/16/bin/initdb -D '$DATA/postgres' --username=postgres --pwfile='$pwfile' --encoding=UTF8 --auth-local=scram-sha-256 --auth-host=scram-sha-256"
  rm -f "$pwfile"
  # Restore our hardened configs (initdb writes defaults)
  cat >"$DATA/postgres/postgresql.conf" <<'EOF'
listen_addresses = '127.0.0.1'
port = 5432
unix_socket_directories = '/tmp/pgsock'
max_connections = 60
shared_buffers = 256MB
work_mem = 4MB
effective_cache_size = 768MB
wal_level = replica
max_wal_size = 512MB
min_wal_size = 80MB
log_destination = 'stderr'
logging_collector = off
EOF
  cat >"$DATA/postgres/pg_hba.conf" <<'EOF'
local   all   all                     scram-sha-256
host    all   all       127.0.0.1/32  scram-sha-256
host    all   all       ::1/128       scram-sha-256
EOF
  chmod 600 "$DATA/postgres/postgresql.conf" "$DATA/postgres/pg_hba.conf"
  touch "$DATA/postgres/.pw_synced"
fi

# If PG_VERSION came from a prior peer-auth init without a password, set postgres password safely once in single-user mode
if [ ! -f "$DATA/postgres/.pw_synced" ]; then
  printf "ALTER ROLE postgres WITH PASSWORD '%s';\n" "$PG_SUPER_PW" | as_pg "/usr/lib/postgresql/16/bin/postgres --single -D '$DATA/postgres' -c config_file='$DATA/postgres/postgresql.conf' postgres" >/dev/null
  touch "$DATA/postgres/.pw_synced"
fi

# Always ensure Redis config lives under /data/redis with loopback-only binding and password auth
cat >"$DATA/redis/redis.conf" <<EOF
bind 127.0.0.1
protected-mode yes
port 6379
daemonize no
dir $DATA/redis
appendonly yes
appendfsync everysec
maxmemory 128mb
maxmemory-policy allkeys-lru
requirepass $REDIS_PW
EOF
chmod 600 "$DATA/redis/redis.conf"

# Bootstrap DB roles & ordered Drizzle migrations before launching supervised workers
as_pg "/usr/lib/postgresql/16/bin/pg_ctl -D '$DATA/postgres' -o '-c config_file=$DATA/postgres/postgresql.conf' -w start"
trap 'as_pg "/usr/lib/postgresql/16/bin/pg_ctl -D '\''$DATA/postgres'\'' -m fast stop" >/dev/null 2>&1 || true' EXIT

export PGPASSWORD="$PG_SUPER_PW"
psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'krikowner') THEN
    CREATE ROLE krikowner LOGIN PASSWORD '$PG_OWNER_PW';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'krikapp') THEN
    CREATE ROLE krikapp LOGIN PASSWORD '$PG_APP_PW';
  END IF;
END
\$\$;
SQL

if ! psql -h 127.0.0.1 -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='krik'" | grep -q 1; then
  createdb -h 127.0.0.1 -U postgres -O krikowner krik
fi

cd /app
MIGRATION_DATABASE_URL="$MIGRATION_DATABASE_URL" node scripts/migrate.mjs

psql -h 127.0.0.1 -U postgres -d krik -v ON_ERROR_STOP=1 <<'SQL'
REVOKE CREATE ON SCHEMA public FROM public;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO krikapp;
REVOKE ALL ON krik_migrations FROM krikapp;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO krikapp;
SQL
unset PGPASSWORD

# Verify bootstrap postgres stops cleanly so supervisord owns its lifecycle
as_pg "/usr/lib/postgresql/16/bin/pg_ctl -D '$DATA/postgres' -m fast -w stop"
trap - EXIT

# Template nginx Host header from PUBLIC_ORIGIN so Altare's proxy matches strict Origin/Host checks
PUBLIC_HOST="${PUBLIC_ORIGIN#https://}"
PUBLIC_HOST="${PUBLIC_HOST%%/*}"
if [ -z "$PUBLIC_HOST" ]; then PUBLIC_HOST="127.0.0.1:8080"; fi
sed "s|__PUBLIC_HOST__|$PUBLIC_HOST|g" /etc/nginx/nginx.conf >/tmp/nginx.conf

# Write runtime supervisord config (drops user= directives automatically on non-root/userns runtimes)
SUP_CONF="/tmp/supervisord.conf"
cp /etc/supervisor/conf.d/krik.conf "$SUP_CONF"
sed -i 's|pidfile=/run/supervisord.pid|pidfile=/tmp/supervisord.pid|' "$SUP_CONF"
sed -i 's|/usr/sbin/nginx -g "daemon off;"|/usr/sbin/nginx -c /tmp/nginx.conf -g "daemon off;"|' "$SUP_CONF"
if [ "$IS_ROOT" != "1" ]; then
  sed -i '/^user=/d' "$SUP_CONF"
fi

exec /usr/bin/supervisord -c "$SUP_CONF"
