-- Who is calling. Identity always comes from the verified token claims, never from a parameter.
set local search_path = app, extensions;
set local role orgrag_owner;

create function app.token_subject() returns uuid
language sql stable set search_path = pg_catalog, pg_temp as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;

create function app.signed_in_person() returns uuid
language sql stable security definer set search_path = app, extensions, pg_temp as $$
  select id from app.people where auth_user_id = app.token_subject() and is_active
$$;

create function app.is_viewing_as() returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(current_setting('app.view_as', true), '') <> ''
$$;

-- The person whose rights apply. Administrators may take another person's rights for reading only.
create function app.current_person() returns uuid
language plpgsql stable security definer set search_path = app, extensions, pg_temp as $$
declare
  target uuid;
begin
  if not app.is_viewing_as() then
    return app.signed_in_person();
  end if;
  select t.id into target
  from app.people t
  where t.id = current_setting('app.view_as')::uuid
    and exists (select 1 from app.people a where a.id = app.signed_in_person() and a.role = 'admin');
  if target is null then
    raise exception 'viewing as another person is reserved for administrators'
      using errcode = 'insufficient_privilege';
  end if;
  return target;
end
$$;

create function app.current_path() returns ltree
language sql stable security definer set search_path = app, extensions, pg_temp as $$
  select path from app.people where id = app.current_person()
$$;

create function app.is_admin() returns boolean
language sql stable security definer set search_path = app, extensions, pg_temp as $$
  select not app.is_viewing_as()
     and exists (select 1 from app.people where id = app.signed_in_person() and role = 'admin')
$$;

create function app.path_label(person uuid) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select replace(person::text, '-', '')
$$;

-- Paths are derived from the manager, whatever the caller supplied.
create function app.derive_person_path() returns trigger
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
begin
  if new.manager_id is null then
    new.path := app.path_label(new.id)::ltree;
  else
    select m.path || app.path_label(new.id) into new.path
    from app.people m where m.id = new.manager_id;
    if not found then
      raise exception 'This manager does not exist.';
    end if;
  end if;
  return new;
end
$$;
create trigger people_derive_path before insert or update of manager_id, path on app.people
  for each row execute function app.derive_person_path();

-- Second barrier behind the column grants: only audited functions change privileged columns.
create function app.guard_privileged_columns() returns trigger
language plpgsql set search_path = app, extensions, pg_temp as $$
begin
  if current_user <> 'orgrag_owner' and (
       (new.id, new.auth_user_id, new.email, new.manager_id, new.role, new.is_active, new.department)
         is distinct from
       (old.id, old.auth_user_id, old.email, old.manager_id, old.role, old.is_active, old.department)
       or new.path <> old.path
     ) then
    raise exception 'role, hierarchy and account fields change only through administrator functions'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
create trigger people_guard_columns before update on app.people
  for each row execute function app.guard_privileged_columns();

create function app.derive_document_owner_path() returns trigger
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
begin
  select path into new.owner_path from app.people where id = new.owner_id;
  if not found then
    raise exception 'documents need an owner in the org chart' using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
create trigger documents_derive_owner_path before insert or update of owner_id, owner_path on app.documents
  for each row execute function app.derive_document_owner_path();
