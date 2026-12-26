begin;
\ir fixture.psql
select plan(55);

-- Visitors who are not signed in: every function and table in the schema is out of reach.
select is((select count(*) from pg_proc p where p.pronamespace = 'app'::regnamespace and has_function_privilege('anon', p.oid, 'execute')),
  0::bigint, 'anon can execute no application function');
select is((select count(*) from pg_class c where c.relnamespace = 'app'::regnamespace and c.relkind in ('r', 'v')
  and has_table_privilege('anon', c.oid, 'select, insert, update, delete')), 0::bigint, 'anon can touch no table');
select is((select count(*) from pg_class where relnamespace = 'app'::regnamespace and relkind = 'r' and not relrowsecurity),
  0::bigint, 'every table has row-level security');
select is((select count(*) from pg_proc p where p.pronamespace = 'app'::regnamespace and p.prosecdef and p.proowner <> 'orgrag_owner'::regrole),
  0::bigint, 'privileged functions never run as a superuser');
select is((select count(*) from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proconfig is null),
  0::bigint, 'every function pins its search path');
select ok(not (select rolbypassrls or rolsuper or rolinherit from pg_roles where rolname = 'orgrag_api'), 'the API role has no rights of its own');
select ok(not (select rolbypassrls or rolsuper from pg_roles where rolname = 'orgrag_worker'), 'the worker obeys row-level security');
set local role anon;
select throws_ok('select app.explain_access(pg_temp.pid(1))', '42501', null, 'anon cannot read access details');
select throws_ok($$select app.request_access('a@b.co', 'A', 'B', 'C', pg_temp.pid(1))$$, '42501', null, 'anon cannot request accounts');
select throws_ok($$select app.decide_access_request(pg_temp.pid(1), true)$$, '42501', null, 'anon cannot approve accounts');
reset role;

-- A signed-in employee.
select pg_temp.act_as(21);
set local role authenticated;
select throws_ok($$update app.people set path = pg_temp.pid(1)::text::extensions.ltree where id = pg_temp.pid(21)$$, '42501', null, 'cannot change own path');
select throws_ok($$update app.people set role = 'admin' where id = pg_temp.pid(21)$$, '42501', null, 'cannot change own role');
select throws_ok($$update app.people set manager_id = null where id = pg_temp.pid(21)$$, '42501', null, 'cannot change own manager');
select throws_ok($$update app.people set auth_user_id = null where id = pg_temp.pid(21)$$, '42501', null, 'cannot change own account link');
select lives_ok($$update app.people set title = 'Engineer' where id = pg_temp.pid(21)$$, 'can change own title');
select is_empty($$update app.people set title = 'Hacked' where id = pg_temp.pid(20) returning 1$$, 'cannot change the title of another person');
select is((select count(*) from app.people), 3::bigint, 'sees only self, manager and CEO');
select throws_ok($$select app.move_person(pg_temp.pid(21), pg_temp.pid(1))$$, '42501', null, 'cannot reorganise');
select throws_ok($$select app.set_person_role(pg_temp.pid(21), 'admin')$$, '42501', null, 'cannot grant roles');
select throws_ok($$select app.resend_invitation(pg_temp.pid(20))$$, '42501', null, 'cannot send invitations');
select throws_ok($$select app.set_person_active(pg_temp.pid(20), false)$$, '42501', null, 'cannot deactivate people');
select throws_ok($$select * from app.explain_access(pg_temp.pid(20))$$, '42501', null, 'cannot inspect the access of the manager');
select throws_ok($$select app.request_access('x@example.test', 'X', 'Y', 'Z', pg_temp.pid(10))$$, '42501', null, 'cannot add people to another team');
select throws_ok($$select app.link_auth_user(pg_temp.pid(1), pg_temp.pid(521))$$, '42501', null, 'cannot take over an account');
select throws_ok($$insert into app.documents (owner_id, title, filename, media_type, size_bytes, sha256)
  values (pg_temp.pid(1), 'x', 'x', 'x', 1, repeat('a', 64))$$, '42501', null, 'cannot file documents under another name');
select throws_ok($$insert into app.chunks (document_id, ordinal) values (pg_temp.pid(1), 1)$$, '42501', null, 'cannot write chunks');
select throws_ok('select * from app.jobs', '42501', null, 'cannot read the job queue');
select is((select count(*) from app.audit_log), 0::bigint, 'cannot read the audit trail');
select throws_ok($$delete from app.audit_log$$, '42501', null, 'cannot erase the audit trail');
select set_config('app.view_as', pg_temp.pid(1)::text, true);
select throws_ok('select count(*) from app.documents', '42501', null, 'cannot view as another person');
reset role;

-- A manager.
select pg_temp.act_as(20);
set local role authenticated;
select is_empty($$delete from app.documents where owner_id = pg_temp.pid(21) and scope = 'personal' returning 1$$, 'cannot delete a personal document of a report');
select is_empty($$delete from app.documents where owner_id = pg_temp.pid(21) and scope = 'corporate' returning 1$$, 'cannot delete a corporate document of a report');
select isnt_empty($$delete from app.documents where owner_id = pg_temp.pid(21) and scope = 'team' returning 1$$, 'can delete a team document of a report');
select is_empty($$update app.documents set scope = 'corporate' where owner_id = pg_temp.pid(22) and scope = 'team' returning 1$$, 'cannot widen the scope of a document of a report');
select ok((select bool_and(title is null) from app.explain_access(pg_temp.pid(22)) where scope = 'personal'), 'personal titles are withheld from the manager');
select lives_ok($$select app.request_access('New@Example.test', 'New Person', 'Engineer', 'Dept', pg_temp.pid(21))$$, 'can request an account inside the team');
select throws_ok($$select app.decide_access_request((select id from app.access_requests), true)$$, '42501', null, 'cannot approve the request');
reset role;

-- An administrator.
select pg_temp.act_as(99);
set local role authenticated;
select is((select count(*) from app.people), 18::bigint, 'sees the whole org chart');
select is((select count(*) from app.documents where scope = 'personal' and owner_id <> pg_temp.pid(99)), 0::bigint, 'gains no access to personal documents');
select lives_ok($$select app.decide_access_request((select id from app.access_requests), true, 'ok')$$, 'approves the request');
select throws_ok($$select app.decide_access_request((select id from app.access_requests), false)$$, 'P0002', null, 'a request is decided once');
select throws_ok($$select app.move_person(pg_temp.pid(1), pg_temp.pid(20))$$, 'P0001', null, 'cannot move the top of the chart');
select throws_ok($$select app.move_person(pg_temp.pid(20), pg_temp.pid(21))$$, 'P0001', null, 'cannot create a reporting cycle');
select isnt_empty($$select 1 from app.audit_log where action = 'access.approved' and actor_id = pg_temp.pid(99)$$, 'the decision is audited');
select app.record_audit_once('document.opened', 'document', 'd1', 10), app.record_audit_once('document.opened', 'document', 'd1', 10),
       app.record_audit_once('document.opened', 'document', 'd2', 10);
select is((select count(*) from app.audit_log where action = 'document.opened'), 2::bigint, 'repeated openings are recorded once per document and period');
select throws_ok($$select app.resend_invitation((select id from app.people where email = 'new@example.test'))$$, 'P0001', null, 'an invitation in progress is not sent twice');
select set_config('app.view_as', pg_temp.pid(21)::text, true);
select is((select count(*) from app.documents where scope = 'personal'), 0::bigint, 'viewing as a person hides personal documents');
select is_empty($$update app.people set title = 'Changed' where id = pg_temp.pid(21) returning 1$$, 'viewing as a person is read-only');
select throws_ok($$insert into app.documents (owner_id, title, filename, media_type, size_bytes, sha256)
  values (pg_temp.pid(21), 'x', 'x', 'x', 1, repeat('a', 64))$$, '42501', null, 'viewing as a person cannot upload');
reset role;
select is((select payload ->> 'person_id' from app.jobs where kind = 'invite'),
  (select id::text from app.people where email = 'new@example.test'), 'the invitation is addressed from the stored person');

-- The triggers hold even for a role that has been granted the columns by mistake.
grant update on app.people, app.audit_log to authenticated;
grant delete on app.audit_log to authenticated;
create policy mistake on app.audit_log for all to authenticated using (true);
select pg_temp.act_as(21);
set local role authenticated;
select throws_ok($$update app.people set role = 'admin' where id = pg_temp.pid(21)$$, '42501',
  'role, hierarchy and account fields change only through administrator functions', 'a trigger protects the role');
select throws_ok($$update app.people set manager_id = pg_temp.pid(1) where id = pg_temp.pid(21)$$, '42501',
  'role, hierarchy and account fields change only through administrator functions', 'a trigger protects the position');
select throws_ok($$update app.audit_log set action = 'x'$$, '42501', 'the audit trail is append-only', 'a trigger keeps the audit trail');
select throws_ok($$delete from app.audit_log$$, '42501', 'the audit trail is append-only', 'a trigger prevents erasing the audit trail');
reset role;
update app.documents set title = 'Renamed' where id = md5(pg_temp.pid(21)::text || 'personal')::uuid;
select is((select count(*) from app.jobs where kind = 'reindex'), 1::bigint, 'renaming a document queues its passages for indexing');
select * from finish();
rollback;
