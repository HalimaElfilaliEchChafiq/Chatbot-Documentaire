-- Tables for the org chart, documents, ingestion jobs, conversations and the audit trail.
create schema if not exists extensions;
create extension if not exists ltree with schema extensions;
create extension if not exists vector with schema extensions;
create extension if not exists pg_textsearch with schema extensions;

create schema app authorization orgrag_owner;
grant usage on schema extensions to public;
grant usage on schema app to authenticated, orgrag_worker;
set local search_path = app, extensions;
set local role orgrag_owner;

create type app.person_role as enum ('member', 'admin');
create type app.document_scope as enum ('personal', 'team', 'corporate');
create type app.document_status as enum ('queued', 'processing', 'ready', 'failed');
create type app.request_status as enum ('pending', 'approved', 'rejected');
create type app.job_kind as enum ('ingest', 'reindex', 'invite', 'purge_file', 'suggest');
create type app.job_status as enum ('queued', 'running', 'done', 'failed');

create table app.people (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  email text not null check (email = lower(email)),
  full_name text not null check (length(full_name) between 1 and 120),
  title text not null check (length(title) between 1 and 120),
  department text not null,
  manager_id uuid references app.people (id) on delete restrict,
  path ltree not null,
  role app.person_role not null default 'member',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint people_email_key unique (email),
  constraint people_not_own_manager check (manager_id is distinct from id)
);
create unique index people_single_root on app.people ((true)) where manager_id is null;
create index people_path_idx on app.people using gist (path);
create index people_manager_idx on app.people (manager_id);

create table app.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references app.people (id) on delete restrict,
  owner_path ltree not null,
  title text not null check (length(title) between 1 and 200),
  filename text not null check (length(filename) between 1 and 255),
  scope app.document_scope not null default 'personal',
  media_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  status app.document_status not null default 'queued',
  stage text not null default 'Waiting for a worker',
  progress smallint not null default 0 check (progress between 0 and 100),
  error text,
  page_count integer,
  duration_s real,
  -- A question that this document answers, shown to people who can open it.
  question text check (length(question) between 1 and 200),
  created_at timestamptz not null default now(),
  ready_at timestamptz
);
create index documents_owner_idx on app.documents (owner_id);
create index documents_owner_path_idx on app.documents using gist (owner_path);
create unique index documents_owner_content_key on app.documents (owner_id, sha256, scope);

create table app.chunks (
  id bigint generated always as identity primary key,
  document_id uuid not null references app.documents (id) on delete cascade,
  ordinal integer not null,
  content text not null,
  search_text text not null,
  section text,
  page_start integer,
  page_end integer,
  t_start real,
  t_end real,
  -- Where each spoken sentence starts, as [position in the content, seconds].
  cues jsonb not null default '[]',
  boxes jsonb not null default '[]',
  token_count integer not null,
  embedding halfvec(1024) not null,
  embedding_model text not null,
  unique (document_id, ordinal)
);
create index chunks_embedding_idx on app.chunks using hnsw (embedding halfvec_cosine_ops);
create index chunks_bm25_idx on app.chunks using bm25 (search_text) with (text_config = 'english');

create table app.jobs (
  id bigint generated always as identity primary key,
  kind app.job_kind not null,
  payload jsonb not null,
  status app.job_status not null default 'queued',
  attempts smallint not null default 0,
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  finished_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
create index jobs_ready_idx on app.jobs (run_after, id) where status in ('queued', 'running');

create table app.conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references app.people (id) on delete cascade,
  title text not null check (length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conversations_owner_idx on app.conversations (owner_id, updated_at desc);

create table app.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references app.conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  outcome text check (outcome in ('answered', 'refused', 'stopped', 'failed')),
  citations jsonb not null default '[]',
  -- Every document whose text the model saw while writing, cited or not.
  document_ids uuid[] not null default '{}',
  timings jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on app.messages (conversation_id, id);

create table app.access_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references app.people (id),
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  full_name text not null check (length(full_name) between 1 and 120),
  title text not null check (length(title) between 1 and 120),
  department text not null check (length(department) between 1 and 80),
  manager_id uuid not null references app.people (id),
  status app.request_status not null default 'pending',
  decided_by uuid references app.people (id),
  decided_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);
create unique index access_requests_open_key on app.access_requests (email) where status = 'pending';

create table app.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references app.people (id),
  viewing_as uuid references app.people (id),
  action text not null,
  target_type text,
  target_id text,
  detail jsonb not null default '{}',
  -- Set for events that are recorded once per period, such as opening a file.
  period_key text unique
);
create index audit_log_at_idx on app.audit_log (at desc);
