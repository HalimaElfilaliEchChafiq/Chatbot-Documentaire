#!/bin/bash
# Creates the login roles and the auth schema on first start of the database volume.
set -euo pipefail

secret() { cat "/secrets/$1"; }

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v auth_password="$(secret db_auth_password)" \
  -v api_password="$(secret db_api_password)" \
  -v worker_password="$(secret db_worker_password)" <<'SQL'
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit;
create role orgrag_owner nologin;

-- The API role owns nothing and inherits nothing: it can only switch to anon or authenticated.
create role orgrag_api login noinherit password :'api_password';
grant anon, authenticated to orgrag_api;

create role orgrag_worker login password :'worker_password';

create role supabase_auth_admin login noinherit createrole password :'auth_password';
create schema auth authorization supabase_auth_admin;
grant create on database postgres to supabase_auth_admin;
alter role supabase_auth_admin set search_path = 'auth';

create database orgrag_eval;
SQL
