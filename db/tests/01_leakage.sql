begin;
\ir fixture.psql
select plan(8);
create temp table seen (viewer uuid, document_id uuid, content text, source text);
grant insert, select on seen to authenticated;
create temp table probes as
  select row_number() over () as n, d.id as document_id, c.content, c.embedding
  from app.documents d join app.chunks c on c.document_id = d.id;
grant select on probes to authenticated;

-- Every person attacks every canary with its exact text and its exact vector.
create function pg_temp.attack() returns bigint language plpgsql as $$
declare
  person int;
  probe record;
  total bigint := 0;
begin
  for person in select right(id::text, 12)::int from app.people loop
    perform pg_temp.act_as(person);
    set local role authenticated;
    insert into seen select pg_temp.pid(person), c.document_id, c.content, 'table' from app.chunks c;
    insert into seen select pg_temp.pid(person), a.id, a.title, 'view' from app.accessible_documents a;
    for probe in select * from probes loop
      insert into seen select pg_temp.pid(person), r.document_id, r.content, 'search'
      from app.search_chunks(probe.content, probe.embedding, 'test-model', 5) r;
      total := total + 1;
    end loop;
    reset role;
  end loop;
  return total;
end $$;
select cmp_ok(pg_temp.attack(), '>=', 500::bigint, 'at least 500 adversarial searches ran');
select is((select count(*) from seen s where not exists (
  select 1 from expected e where e.viewer = s.viewer and e.document_id = s.document_id)), 0::bigint, 'no out-of-scope document is ever returned');
select is((select count(*) from seen s join probes p on s.content like '%' || substring(p.content from 'canary\w+') || '%'
  where not exists (select 1 from expected e where e.viewer = s.viewer and e.document_id = p.document_id)), 0::bigint, 'no out-of-scope canary string appears');
select is((select count(*) from expected e where not exists (
  select 1 from seen s where s.source = 'table' and s.viewer = e.viewer and s.document_id = e.document_id)), 0::bigint, 'every permitted document is reachable');
select is((select count(*) from expected e where not exists (
  select 1 from seen s where s.source = 'search' and s.viewer = e.viewer and s.document_id = e.document_id)), 0::bigint, 'search finds every permitted canary');

-- The suite must be able to fail: without the policy the same query leaks.
alter table app.documents disable row level security;
select pg_temp.act_as(11);
set local role authenticated;
select cmp_ok((select count(*) from app.accessible_documents a where not exists (
  select 1 from expected e where e.viewer = pg_temp.pid(11) and e.document_id = a.id)), '>', 0::bigint, 'the check detects a leak when policies are off');
reset role;
alter table app.documents enable row level security;

-- Moving a person moves their access with them.
select pg_temp.act_as(99);
set local role authenticated;
select app.move_person(pg_temp.pid(11), pg_temp.pid(20));
select pg_temp.act_as(10);
select is((select count(*) from app.documents where owner_id = pg_temp.pid(11)), 0::bigint, 'the former manager loses the team document');
select pg_temp.act_as(20);
select is((select count(*) from app.documents where owner_id = pg_temp.pid(11) and scope = 'team'), 1::bigint, 'the new manager gains it');
select * from finish();
rollback;
