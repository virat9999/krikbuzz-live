#!/bin/sh
set -eu

DATA="${DATA_DIR:-/data}"
mkdir -p "$DATA/backups"

while true; do
  if pg_isready -h 127.0.0.1 -p 5432 -q; then
    ts="$(date -u +%Y%m%d)"
    out="$DATA/backups/krik-$ts.dump"
    if [ ! -f "$out" ]; then
      set -a
      . "$DATA/secrets.env"
      set +a
      tmp="$out.tmp"
      if PGPASSWORD="$PG_OWNER_PW" pg_dump -h 127.0.0.1 -U krikowner -Fc krik > "$tmp" && pg_restore --list "$tmp" >/dev/null; then
        mv "$tmp" "$out"
        echo "BACKUP_OK $out $(du -h "$out" | cut -f1)"
      else
        rm -f "$tmp"
        echo "BACKUP_FAIL $ts" >&2
      fi
      find "$DATA/backups" -name 'krik-*.dump' -mtime +7 -delete
    fi
  fi
  sleep 3600
done
