-- ════════════════════════════════════════════════════════════════════════
-- 0006 · Backups: a record of each encrypted weekly backup.
-- Design: docs/ARCHITECTURE.md §11.5, how-to: docs/BACKUPS.md.
--
-- The backup workflow connects with the database password and inserts a row
-- after it has pushed the encrypted file. Nothing else can see this table;
-- the admin reads only the latest time, through admin_overview().
-- ════════════════════════════════════════════════════════════════════════

create table app.backups (
  id bigint generated always as identity primary key,
  taken_at timestamptz not null default now(),
  file text not null check (char_length(file) <= 200),
  size_bytes bigint not null check (size_bytes > 0)
);
revoke all on app.backups from public, anon, authenticated;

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
    'last_backup', (select jsonb_build_object('taken_at', taken_at, 'file', file, 'size_bytes', size_bytes) from app.backups order by taken_at desc limit 1),
    'schema_version', (select max(version) from app.schema_version),
    'security_problems', coalesce((select jsonb_agg(jsonb_build_object('object', object, 'problem', problem)) from app.security_report()), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

insert into app.schema_version (version, note) values (5, 'backup log');
