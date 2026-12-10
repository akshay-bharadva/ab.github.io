-- ════════════════════════════════════════════════════════════════════════
-- 0003 · Admin: what the /admin pages may ask the database.
-- Design: docs/ARCHITECTURE.md §11.
--
-- The browser never reads the `app` schema. It calls two functions:
--   admin_status()    any signed-in user: "am I the owner, is this session
--                     MFA-verified?" Used only to pick the next screen.
--   admin_overview()  the owner with MFA only: dashboard numbers and the
--                     security report. Everyone else gets an error.
-- Visitors (anon) can call neither.
-- ════════════════════════════════════════════════════════════════════════

create or replace function public.admin_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'owner_account', exists (select 1 from app.owner where id = auth.uid()),
    'owner_configured', exists (select 1 from app.owner),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'is_owner', app.is_owner()
  );
$$;
revoke all on function public.admin_status() from public, anon;
grant execute on function public.admin_status() to authenticated;

create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.is_owner() then
    raise exception 'owner with MFA required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'posts', (select jsonb_object_agg(status, n) from (select status::text, count(*) n from public.posts group by status) s),
    'projects', (select jsonb_object_agg(status, n) from (select status::text, count(*) n from public.projects group by status) s),
    'messages_new', (select count(*) from public.messages where status = 'new'),
    'messages_total', (select count(*) from public.messages),
    'last_heartbeat', (select max(pinged_at) from app.heartbeat),
    'schema_version', (select max(version) from app.schema_version),
    'security_problems', coalesce((select jsonb_agg(jsonb_build_object('object', object, 'problem', problem)) from app.security_report()), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

insert into app.schema_version (version, note) values (2, 'admin functions');
