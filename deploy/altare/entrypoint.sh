#!/bin/sh
set -eu

DATA="${DATA_DIR:-/data}"
mkdir -p "$DATA/postgres" "$DATA/redis" "$DATA/backups" "$DATA/logs" /var/run/postgresql
chown postgres:postgres "$DATA/postgres" "$DATA/backups" /var/run/postgresql
chmod 700 "$DATA/postgres" "$DATA/backups"
chown krik:krik "$DATA/logs" /app/.local
chmod 750 "$DATA/logs"

# Generate durable secrets once inside /data so restarts/redeploys never rotate JWT/DB/Redis/VAPID keys.
if [ ! -f "$DATA/secrets.env" ]; then
  umask 077
  pg_owner_pw="$(openssl rand -hex 24)"
  pg_app_pw="$(openssl rand -hex 24)"
  redis_pw="$(openssl rand -hex 24)"
  jwt_hex="$(openssl rand -hex 32)"
  push_hex="$(openssl rand -hex 32)"
  vapid_lines="$(node -e "import('web-push').then(w => { const k = w.default ? w.default.generateVAPIDKeys() : w.generateVAPIDKeys(); console.log('VAPID_PUBLIC_KEY=' + k.publicKey + '\nVAPID_PRIVATE_KEY=' + k.privateKey); })")"
  cat >"$DATA/secrets.env" <<EOF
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
  chown root:krik "$DATA/secrets.env"
  chmod 640 "$DATA/secrets.env"
fi

# Ensure runtime group can read /data/secrets.env cleanly
chown root:krik "$DATA/secrets.env"
chmod 640 "$DATA/secrets.env"
set -a
. "$DATA/secrets.env"
set +a

# Initialize PostgreSQL 16 cluster under /data/postgres once
if [ ! -f "$DATA/postgres/PG_VERSION" ]; then
  su -s /bin/sh postgres -c "/usr/lib/postgresql/16/bin/initdb -D '$DATA/postgres' --username=postgres --encoding=UTF8 --auth-local=peer --auth-host=scram-sha-256"
  cat >"$DATA/postgres/postgresql.conf" <<'EOF'
listen_addresses = '127.0.0.1'
port = 5432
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
local   all   postgres                  peer
host    all   all       127.0.0.1/32    scram-sha-256
host    all   all       ::1/128         scram-sha-256
EOF
  chown postgres:postgres "$DATA/postgres/postgresql.conf" "$DATA/postgres/pg_hba.conf"
  chmod 600 "$DATA/postgres/postgresql.conf" "$DATA/postgres/pg_hba.conf"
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
su -s /bin/sh postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D '$DATA/postgres' -o '-c config_file=$DATA/postgres/postgresql.conf' -w start"
trap 'su -s /bin/sh postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D '\''$DATA/postgres'\'' -m fast stop" >/dev/null 2>&1 || true' EXIT

su -s /bin/sh postgres -c "psql -v ON_ERROR_STOP=1" <<SQL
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

if ! su -s /bin/sh postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='krik'\"" | grep -q 1; then
  su -s /bin/sh postgres -c "createdb -O krikowner krik"
fi

cd /app
MIGRATION_DATABASE_URL="$MIGRATION_DATABASE_URL" node scripts/migrate.mjs

su -s /bin/sh postgres -c "psql -d krik -v ON_ERROR_STOP=1" <<'SQL'
REVOKE CREATE ON SCHEMA public FROM public;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO krikapp;
REVOKE ALL ON krik_migrations FROM krikapp;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO krikapp;
SQL

# Verify bootstrap postgres stops cleanly so supervisord owns its lifecycle
su -s /bin/sh postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D '$DATA/postgres' -m fast -w stop"
trap - EXIT

exec /usr/bin/supervisord -c /etc/supervisor/conf.d/krik.conf
