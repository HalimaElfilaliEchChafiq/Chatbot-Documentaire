#!/bin/bash
# Applies db/migrations in order, once each, to every database named in MIGRATE_DATABASES.
set -euo pipefail

export PGPASSWORD="${PGPASSWORD:-$(cat /secrets/db_admin_password)}"
for database in ${MIGRATE_DATABASES:-postgres orgrag_eval}; do
  run() { PGOPTIONS="-c client_min_messages=warning" psql -v ON_ERROR_STOP=1 -q -h "${PGHOST:-db}" -U postgres -d "$database" "$@"; }
  run -c "create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())"
  for file in /db/migrations/*.sql; do
    name="$(basename "$file")"
    if [ -z "$(run -Atc "select 1 from public.schema_migrations where name = '$name'")" ]; then
      run -1 -f "$file" -c "reset role; insert into public.schema_migrations (name) values ('$name')"
      echo "applied $name to $database"
    fi
  done
done
