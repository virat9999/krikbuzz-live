#!/bin/sh
set -eu

svc="${1:?Usage: krik-run-service.sh <api|hub|simulator|relay|worker|push>}"
DATA="${DATA_DIR:-/data}"

# Wait for loopback Postgres before starting any Node worker
until pg_isready -h 127.0.0.1 -p 5432 -q; do
  sleep 1
done

set -a
. "$DATA/secrets.env"
set +a

# Ensure worker/api/hub never inherit migration credentials
unset MIGRATION_DATABASE_URL PG_OWNER_PW PG_APP_PW REDIS_PW

export NODE_ENV=production
export KRIK_COMMENTARY_BATCH="${KRIK_COMMENTARY_BATCH:-120}"
export KRIK_COMMENTARY_WAIT_MS="${KRIK_COMMENTARY_WAIT_MS:-297500}"
export KRIK_COMMENTARY_DAILY_LIMIT="${KRIK_COMMENTARY_DAILY_LIMIT:-380}"
export KRIK_AI_INTERACTIVE_DAILY_LIMIT="${KRIK_AI_INTERACTIVE_DAILY_LIMIT:-120}"
export KRIK_AI_RPM_LIMIT="${KRIK_AI_RPM_LIMIT:-12}"

case "$svc" in
  api)
    export PORT=3000
    exec node dist/server.js
    ;;
  hub)
    export PORT=3001
    exec node dist/server.js
    ;;
  simulator)
    unset GEMINI_API_KEY GROQ_API_KEY VAPID_PRIVATE_KEY RESEND_API_KEY BREVO_API_KEY
    exec node dist/simulator.js
    ;;
  relay)
    unset GEMINI_API_KEY GROQ_API_KEY VAPID_PRIVATE_KEY RESEND_API_KEY BREVO_API_KEY
    exec node scripts/publish.mjs
    ;;
  worker)
    unset VAPID_PRIVATE_KEY RESEND_API_KEY BREVO_API_KEY
    if [ -z "${GEMINI_API_KEY:-}" ] && [ -z "${GROQ_API_KEY:-}" ] && [ -z "${OLLAMA_MODEL:-}" ]; then
      echo "AI worker idle: no provider key configured yet"
      exec sleep 300
    fi
    exec node dist/worker.js
    ;;
  push)
    unset GEMINI_API_KEY GROQ_API_KEY RESEND_API_KEY BREVO_API_KEY
    exec node scripts/push.mjs
    ;;
  *)
    echo "Unknown service: $svc" >&2
    exit 1
    ;;
esac
