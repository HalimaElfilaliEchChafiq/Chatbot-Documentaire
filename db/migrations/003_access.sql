-- Row-level security. Three rules decide document access:
--   personal   the owner only
--   team       the owner and everyone above the owner
--   corporate  the owner and everyone below the owner
set local search_path = app, extensions;
set local role orgrag_owner;

alter table app.people enable row level security;
alter table app.documents enable row level security;
alter table app.chunks enable row level security;
alter table app.jobs enable row level security;
alter table app.conversations enable row level security;
alter table app.messages enable row level security;
alter table app.access_requests enable row level security;
alter table app.audit_log enable row level security;

grant select, update (full_name, title) on app.people to authenticated;
grant select, delete, insert (id, owner_id, title, filename, scope, media_type, size_bytes, sha256),
  update (title, scope) on app.documents to authenticated;
grant select on app.chunks to authenticated;
grant select, delete, insert (id, owner_id, title), update (title, updated_at) on app.conversations to authenticated;
grant select, insert (conversation_id, role, content, outcome, citations, document_ids, timings) on app.messages to authenticated;
grant select on app.access_requests, app.audit_log to authenticated;

create policy people_read on app.people for select to authenticated using (
  path <@ (select app.current_path()) or path @> (select app.current_path()) or (select app.is_admin())
);
create policy people_update_self on app.people for update to authenticated
  using (id = (select app.current_person()) and not app.is_viewing_as())
  with check (id = (select app.current_person()));

-- Personal files stay hidden from an administrator who is viewing as their owner.
create policy documents_read on app.documents for select to authenticated using (
  (scope = 'personal' and owner_id = (select app.current_person()) and not (select app.is_viewing_as()))
  or (scope = 'team' and owner_path <@ (select app.current_path()))
  or (scope = 'corporate' and owner_path @> (select app.current_path()))
);
create policy documents_insert on app.documents for insert to authenticated
  with check (owner_id = (select app.current_person()) and not app.is_viewing_as());
create policy documents_update on app.documents for update to authenticated
  using (owner_id = (select app.current_person()) and not app.is_viewing_as())
  with check (owner_id = (select app.current_person()));
-- Managers may remove a report's team documents. Personal and corporate files belong to their owner.
create policy documents_delete on app.documents for delete to authenticated using (
  not app.is_viewing_as() and (
    owner_id = (select app.current_person())
    or (scope = 'team' and owner_path <@ (select app.current_path()))
  )
);
create policy chunks_read on app.chunks for select to authenticated
  using (document_id in (select id from app.documents));

create policy conversations_own on app.conversations for all to authenticated
  using (owner_id = (select app.current_person()) and not (select app.is_viewing_as()))
  with check (owner_id = (select app.current_person()) and not (select app.is_viewing_as()));
create policy messages_read on app.messages for select to authenticated
  using (conversation_id in (select id from app.conversations));
create policy messages_insert on app.messages for insert to authenticated
  with check (conversation_id in (select id from app.conversations));

create policy access_requests_read on app.access_requests for select to authenticated
  using ((select app.is_admin()) or requested_by = (select app.current_person()));
create policy audit_log_read on app.audit_log for select to authenticated using ((select app.is_admin()));

-- The ingestion worker writes processing results. It has no access to conversations or the audit trail.
grant select, update (status, stage, progress, error, page_count, duration_s, question, ready_at) on app.documents to orgrag_worker;
grant select, insert, delete, update (search_text, embedding, embedding_model) on app.chunks to orgrag_worker;
grant select, update, insert (kind, payload) on app.jobs to orgrag_worker;
grant select (id, email, full_name, auth_user_id, is_active) on app.people to orgrag_worker;
create policy worker_documents_read on app.documents for select to orgrag_worker using (true);
create policy worker_documents_update on app.documents for update to orgrag_worker using (true);
create policy worker_chunks on app.chunks for all to orgrag_worker using (true) with check (true);
create policy worker_jobs on app.jobs for all to orgrag_worker using (true) with check (true);
create policy worker_people on app.people for select to orgrag_worker using (true);

-- The documents the caller may open, and the rule that grants each one.
create view app.accessible_documents with (security_invoker = true) as
select d.*,
  case
    when d.owner_id = app.current_person() then 'owner'
    when d.scope = 'team' then 'reports_to_you'
    else 'shared_from_above'
  end as access_reason
from app.documents d;
grant select on app.accessible_documents to authenticated;
