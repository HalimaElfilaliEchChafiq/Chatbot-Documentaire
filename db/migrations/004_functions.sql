-- Audited operations. Each function derives the caller from the token and checks authorization itself.
set local search_path = app, extensions;
set local role orgrag_owner;

create function app.record_audit(p_action text, p_target_type text, p_target_id text, p_detail jsonb default '{}')
returns void language sql security definer set search_path = app, extensions, pg_temp as $$
  insert into app.audit_log (actor_id, viewing_as, action, target_type, target_id, detail)
  select app.signed_in_person(), case when app.is_viewing_as() then app.current_person() end,
         left(p_action, 80), left(p_target_type, 40), left(p_target_id, 80), p_detail
  where app.signed_in_person() is not null
$$;

-- For events that repeat, such as the range requests of a media player: one entry per person, target and period.
create function app.record_audit_once(
  p_action text, p_target_type text, p_target_id text, p_minutes integer, p_detail jsonb default '{}'
) returns void language sql security definer set search_path = app, extensions, pg_temp as $$
  insert into app.audit_log (actor_id, viewing_as, action, target_type, target_id, detail, period_key)
  select e.actor, e.viewing, left(p_action, 80), left(p_target_type, 40), left(p_target_id, 80), p_detail,
         concat_ws('|', e.actor, e.viewing, left(p_action, 80), left(p_target_id, 80),
                   floor(extract(epoch from now()) / (60 * greatest(p_minutes, 1))))
  from (select app.signed_in_person() as actor,
               case when app.is_viewing_as() then app.current_person() end as viewing) e
  where e.actor is not null
  on conflict (period_key) do nothing
$$;

create function app.forbid_audit_change() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'the audit trail is append-only' using errcode = 'insufficient_privilege';
end
$$;
create trigger audit_log_append_only before update or delete on app.audit_log
  for each row execute function app.forbid_audit_change();

create function app.require_admin() returns uuid
language plpgsql stable security definer set search_path = app, extensions, pg_temp as $$
begin
  if not app.is_admin() then
    raise exception 'administrator role required' using errcode = 'insufficient_privilege';
  end if;
  return app.signed_in_person();
end
$$;

create function app.move_person(p_person uuid, p_manager uuid) returns void
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
declare
  old_path ltree;
  manager_path ltree;
begin
  perform app.require_admin();
  -- One reorganisation at a time, so that concurrent moves cannot build a cycle.
  perform pg_advisory_xact_lock(hashtext('app.move_person'));
  select path into old_path from app.people where id = p_person and manager_id is not null;
  if not found then
    raise exception 'The person at the top of the org chart cannot be moved.';
  end if;
  select path into manager_path from app.people where id = p_manager and is_active;
  if not found then
    raise exception 'The new manager must be an active person.';
  end if;
  if manager_path <@ old_path then
    raise exception 'A person cannot report to someone below them.';
  end if;
  update app.people set manager_id = p_manager where id = p_person;
  -- Each level derives its path from the level above, so descendants are refreshed top-down.
  declare descendant uuid;
  begin
    for descendant in
      select id from app.people where path <@ old_path and id <> p_person order by nlevel(path)
    loop
      update app.people set path = path where id = descendant;
    end loop;
  end;
  update app.documents d set owner_path = d.owner_path
  from app.people p where p.id = d.owner_id and p.path is distinct from d.owner_path;
  perform app.record_audit('person.moved', 'person', p_person::text, jsonb_build_object('manager_id', p_manager));
end
$$;

create function app.set_person_role(p_person uuid, p_role app.person_role) returns void
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
begin
  if app.require_admin() = p_person then
    raise exception 'administrators cannot change their own role' using errcode = 'insufficient_privilege';
  end if;
  update app.people set role = p_role where id = p_person;
  perform app.record_audit('person.role_changed', 'person', p_person::text, jsonb_build_object('role', p_role));
end
$$;

create function app.set_person_active(p_person uuid, p_active boolean) returns void
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
begin
  if app.require_admin() = p_person then
    raise exception 'administrators cannot deactivate themselves' using errcode = 'insufficient_privilege';
  end if;
  update app.people set is_active = p_active where id = p_person;
  perform app.record_audit('person.active_changed', 'person', p_person::text, jsonb_build_object('active', p_active));
end
$$;

create function app.request_access(p_email text, p_full_name text, p_title text, p_department text, p_manager uuid)
returns uuid language plpgsql security definer set search_path = app, extensions, pg_temp as $$
declare
  request uuid;
begin
  if app.is_viewing_as() or not exists (
    select 1 from app.people where id = p_manager and is_active and path <@ app.current_path()
  ) then
    raise exception 'new colleagues must report to you or to someone below you' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from app.people where email = lower(p_email)) then
    raise exception 'this email address already has an account' using errcode = 'unique_violation';
  end if;
  insert into app.access_requests (requested_by, email, full_name, title, department, manager_id)
  values (app.current_person(), lower(p_email), p_full_name, p_title, p_department, p_manager)
  returning id into request;
  perform app.record_audit('access.requested', 'access_request', request::text);
  return request;
end
$$;

create function app.decide_access_request(p_request uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
declare
  admin uuid := app.require_admin();
  request app.access_requests;
  person uuid;
begin
  select * into request from app.access_requests where id = p_request and status = 'pending' for update;
  if not found then
    raise exception 'this request is not pending' using errcode = 'no_data_found';
  end if;
  if request.requested_by = admin then
    raise exception 'a second administrator must decide your own request' using errcode = 'insufficient_privilege';
  end if;
  update app.access_requests
  set status = case when p_approve then 'approved' else 'rejected' end::app.request_status,
      decided_by = admin, decided_at = now(), note = left(p_note, 500)
  where id = p_request;
  if p_approve then
    insert into app.people (email, full_name, title, department, manager_id)
    values (request.email, request.full_name, request.title, request.department, request.manager_id)
    returning id into person;
    insert into app.jobs (kind, payload) values ('invite', jsonb_build_object('person_id', person));
  end if;
  perform app.record_audit(case when p_approve then 'access.approved' else 'access.rejected' end,
                           'access_request', p_request::text);
end
$$;

-- Queues the invitation again, for people whose email got lost or whose link has expired.
create function app.resend_invitation(p_person uuid) returns void
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
begin
  perform app.require_admin();
  if not exists (select 1 from app.people where id = p_person and is_active) then
    raise exception 'Only active people can be invited.';
  end if;
  if exists (
    select 1 from app.jobs
    where kind = 'invite' and status in ('queued', 'running') and payload ->> 'person_id' = p_person::text
      and run_after <= now()
  ) then
    raise exception 'An invitation is already being sent.';
  end if;
  -- An attempt that is waiting for a later time is replaced by this one.
  update app.jobs set status = 'failed', finished_at = now(), error = 'replaced by a new invitation'
  where kind = 'invite' and status = 'queued' and payload ->> 'person_id' = p_person::text;
  insert into app.jobs (kind, payload) values ('invite', jsonb_build_object('person_id', p_person, 'again', true));
  perform app.record_audit('person.invited_again', 'person', p_person::text);
end
$$;

-- Called by the worker once Supabase Auth has created the invited account.
create function app.link_auth_user(p_person uuid, p_auth_user uuid) returns void
language sql security definer set search_path = app, extensions, pg_temp as $$
  update app.people set auth_user_id = p_auth_user where id = p_person and auth_user_id is null
$$;

create function app.enqueue_ingestion() returns trigger
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
begin
  insert into app.jobs (kind, payload) values ('ingest', jsonb_build_object('document_id', new.id));
  return new;
end
$$;
create trigger documents_enqueue after insert on app.documents
  for each row execute function app.enqueue_ingestion();

-- Passages are indexed together with the title of their document.
create function app.enqueue_reindex() returns trigger
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
begin
  insert into app.jobs (kind, payload) values ('reindex', jsonb_build_object('document_id', new.id));
  return new;
end
$$;
create trigger documents_reindex after update of title on app.documents
  for each row when (old.title is distinct from new.title and new.status in ('processing', 'ready'))
  execute function app.enqueue_reindex();

-- A question is written once a document can be searched, and never for a personal one.
create function app.enqueue_suggestion() returns trigger
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
begin
  insert into app.jobs (kind, payload) values ('suggest', jsonb_build_object('document_id', new.id));
  return new;
end
$$;
create trigger documents_suggest after update of status, scope on app.documents
  for each row when (
    new.status = 'ready' and new.scope <> 'personal' and new.question is null
    and (old.status is distinct from new.status or old.scope is distinct from new.scope)
  )
  execute function app.enqueue_suggestion();

create function app.enqueue_file_purge() returns trigger
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
begin
  insert into app.jobs (kind, payload) values ('purge_file', jsonb_build_object('document_id', old.id));
  return old;
end
$$;
create trigger documents_purge after delete on app.documents
  for each row execute function app.enqueue_file_purge();

create function app.retry_ingestion(p_document uuid) returns void
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
begin
  update app.documents set status = 'queued', stage = 'Waiting for a worker', progress = 0, error = null
  where id = p_document and status = 'failed' and owner_id = app.current_person() and not app.is_viewing_as();
  if not found then
    raise exception 'no failed document with this id' using errcode = 'no_data_found';
  end if;
  insert into app.jobs (kind, payload) values ('ingest', jsonb_build_object('document_id', p_document));
end
$$;

-- What a person can open, and which node of the org chart grants it. Reserved for administrators, the
-- person, and the people above them. Titles the caller has no right to see are withheld.
create function app.explain_access(p_person uuid)
returns table (document_id uuid, title text, scope app.document_scope, granted_by uuid, granted_by_name text,
               rule text, media_type text)
language plpgsql stable security definer set search_path = app, extensions, pg_temp as $$
declare
  target_path ltree;
  caller_path ltree := app.current_path();
  caller uuid := app.current_person();
  caller_is_admin boolean := app.is_admin();
begin
  select p.path into target_path from app.people p where p.id = p_person;
  if target_path is null or not coalesce(caller_is_admin or target_path <@ caller_path, false) then
    raise exception 'access details are limited to your own part of the organisation'
      using errcode = 'insufficient_privilege';
  end if;
  return query
  select d.id,
    case
      when d.scope = 'personal' then case when d.owner_id = caller and not app.is_viewing_as() then d.title end
      when caller_is_admin then d.title
      when d.scope = 'team' and d.owner_path <@ caller_path then d.title
      when d.scope = 'corporate' and d.owner_path @> caller_path then d.title
    end,
    d.scope, o.id, o.full_name,
    case when d.owner_id = p_person then 'owner' when d.scope = 'team' then 'reports_to_you' else 'shared_from_above' end,
    d.media_type
  from app.documents d join app.people o on o.id = d.owner_id
  where (d.scope = 'personal' and d.owner_id = p_person)
     or (d.scope = 'team' and d.owner_path <@ target_path)
     or (d.scope = 'corporate' and d.owner_path @> target_path)
  order by d.scope, o.path, d.title;
end
$$;

revoke execute on all functions in schema app from public, anon;
alter default privileges for role orgrag_owner in schema app revoke execute on functions from public;
alter default privileges for role orgrag_owner revoke execute on functions from public;
grant execute on function
  app.token_subject(), app.signed_in_person(), app.is_viewing_as(), app.current_person(), app.current_path(),
  app.is_admin(), app.record_audit(text, text, text, jsonb),
  app.record_audit_once(text, text, text, integer, jsonb), app.resend_invitation(uuid), app.move_person(uuid, uuid),
  app.set_person_role(uuid, app.person_role), app.set_person_active(uuid, boolean),
  app.request_access(text, text, text, text, uuid), app.decide_access_request(uuid, boolean, text),
  app.retry_ingestion(uuid), app.explain_access(uuid)
to authenticated;
grant execute on function app.link_auth_user(uuid, uuid) to orgrag_worker;
