#!/usr/bin/env bash
# Runs the pgTAP suites against a throwaway database container.
set -euo pipefail
export MSYS_NO_PATHCONV=1
root="$(cd "$(dirname "$0")/.." && (pwd -W 2>/dev/null || pwd))"
name="orgrag-db-test-$$"
docker build -q --target test -t orgrag-db:test "$root/db" >/dev/null
trap 'docker rm -f "$name" >/dev/null 2>&1' EXIT
# The passwords below exist only inside this container.
docker run -d --name "$name" -e POSTGRES_PASSWORD=throwaway --tmpfs /var/lib/postgresql/data --entrypoint bash orgrag-db:test -c \
  'mkdir -p /secrets && for s in db_auth_password db_api_password db_worker_password; do echo throwaway > /secrets/$s; done && chmod -R a+rX /secrets && exec docker-entrypoint.sh postgres -c shared_preload_libraries=vector,pg_textsearch -c fsync=off' >/dev/null
for _ in $(seq 60); do docker exec "$name" pg_isready -q -h 127.0.0.1 -U postgres && break; sleep 0.5; done
docker exec -e PGPASSWORD=throwaway -e PGHOST=127.0.0.1 -e MIGRATE_DATABASES=postgres "$name" migrate
docker exec -e PGPASSWORD=throwaway "$name" bash -c 'pg_prove -j 4 -h 127.0.0.1 -U postgres -d postgres /db/tests/*.sql'
