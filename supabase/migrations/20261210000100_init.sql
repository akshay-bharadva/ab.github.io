-- ════════════════════════════════════════════════════════════════════════
-- 0001 · Foundation: owner identity, public content, health, keep-alive.
-- Design: docs/ARCHITECTURE.md §1.2, §3, §5, §11.
--
-- Security model in one paragraph:
--   * One owner. app.is_owner() is true only for the user in app.owner AND
--     only on an MFA-verified session (JWT aal = 'aal2').
--   * Public content lives in `public`. Visitors (anon) can read published
--     rows and nothing else. Every write needs app.is_owner().
--   * The `app` schema holds internals and is not readable by anyone.
--   * Contact messages are written only through submit_message(), which
--     validates and rate-limits; nobody but the owner can read them.
-- ════════════════════════════════════════════════════════════════════════

create schema if not exists app;
revoke all on schema app from public, anon, authenticated;
-- Policies call app.is_owner() as the requesting role, so roles need to reach the function (not the tables).
grant usage on schema app to anon, authenticated;

-- ── Schema version: the site checks this before trusting the database ───
create table app.schema_version (
  version int primary key,
  applied_at timestamptz not null default now(),
  note text
);
insert into app.schema_version (version, note) values (1, 'foundation');

-- ── Owner ─────────────────────────────────────────────────────────────────
create table app.owner (
  id uuid primary key references auth.users (id) on delete cascade,
  singleton boolean not null default true unique check (singleton)
);
comment on table app.owner is
  'Exactly one row: the site owner. Add yourself once: insert into app.owner (id) values (''<your auth user id>'');';

create or replace function app.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from app.owner where id = auth.uid())
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;
revoke all on function app.is_owner() from public;
grant execute on function app.is_owner() to anon, authenticated, service_role;

create or replace function app.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ── Content ───────────────────────────────────────────────────────────────
create type public.content_status as enum ('draft', 'published', 'archived');

-- Singleton documents (site, home, about, now, uses). Shapes are validated by
-- the same zod schemas the static files use (src/lib/content/schemas.ts).
create table public.site_documents (
  key text primary key check (key in ('site', 'home', 'about', 'now', 'uses')),
  data jsonb not null check (jsonb_typeof(data) in ('object', 'array')),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  status public.content_status not null default 'draft',
  published_at timestamptz,
  sort_order int not null default 0,
  featured boolean not null default false,
  title text not null check (char_length(title) between 1 and 160),
  subtitle text,
  summary text not null check (char_length(summary) <= 200),
  kind text not null check (kind in ('case_study', 'project', 'oss', 'experiment')),
  role text not null,
  company text,
  team_size int check (team_size > 0),
  start_month text not null check (start_month ~ '^\d{4}-\d{2}(-\d{2})?$'),
  end_month text check (end_month ~ '^\d{4}-\d{2}(-\d{2})?$'),
  cover text,
  cover_alt text,
  stack text[] not null default '{}',
  tags text[] not null default '{}',
  metrics jsonb not null default '[]' check (jsonb_typeof(metrics) = 'array'),
  links jsonb not null default '{}' check (jsonb_typeof(links) = 'object'),
  toc boolean not null default true,
  body_md text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A published row must say when it was published.
  check (status <> 'published' or published_at is not null)
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  status public.content_status not null default 'draft',
  published_at timestamptz,
  title text not null check (char_length(title) between 1 and 200),
  subtitle text,
  excerpt text not null check (char_length(excerpt) <= 240),
  body_md text not null default '',
  tags text[] not null default '{}',
  featured boolean not null default false,
  canonical_url text check (canonical_url ~ '^https?://'),
  toc boolean not null default true,
  content_updated_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'published' or published_at is not null)
);

create index projects_listing on public.projects (status, featured desc, sort_order);
create index posts_listing on public.posts (status, published_at desc);

create trigger site_documents_touch before update on public.site_documents for each row execute function app.touch_updated_at();
create trigger projects_touch before update on public.projects for each row execute function app.touch_updated_at();
create trigger posts_touch before update on public.posts for each row execute function app.touch_updated_at();

alter table public.site_documents enable row level security;
alter table public.projects enable row level security;
alter table public.posts enable row level security;

create policy "public reads documents" on public.site_documents
  for select to anon, authenticated using (true);
create policy "owner writes documents" on public.site_documents
  for all to authenticated using (app.is_owner()) with check (app.is_owner());

create policy "public reads published projects" on public.projects
  for select to anon, authenticated
  using ((status = 'published' and published_at <= now()) or app.is_owner());
create policy "owner writes projects" on public.projects
  for all to authenticated using (app.is_owner()) with check (app.is_owner());

create policy "public reads published posts" on public.posts
  for select to anon, authenticated
  using ((status = 'published' and published_at <= now()) or app.is_owner());
create policy "owner writes posts" on public.posts
  for all to authenticated using (app.is_owner()) with check (app.is_owner());

-- Explicit grants (Supabase's defaults are broad; be precise instead).
revoke all on public.site_documents, public.projects, public.posts from anon, authenticated;
grant select on public.site_documents, public.projects, public.posts to anon;
grant select, insert, update, delete on public.site_documents, public.projects, public.posts to authenticated;

-- ── Contact messages ──────────────────────────────────────────────────────
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  reason text not null check (reason in ('job', 'freelance', 'collab', 'speaking', 'other')),
  body text not null check (char_length(body) between 20 and 5000),
  status text not null default 'new' check (status in ('new', 'read', 'replied', 'archived', 'spam')),
  created_at timestamptz not null default now()
);
create index messages_rate on public.messages (lower(email), created_at desc);
alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated;
grant select, update, delete on public.messages to authenticated;
create policy "owner manages messages" on public.messages
  for all to authenticated using (app.is_owner()) with check (app.is_owner());

-- The only way in: validates, drops bots via a honeypot, and rate-limits.
create or replace function public.submit_message(
  p_name text,
  p_email text,
  p_reason text,
  p_body text,
  p_website text default null -- honeypot: real people leave it empty
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent int;
begin
  if coalesce(p_website, '') <> '' then
    return true; -- pretend success; store nothing
  end if;
  select count(*) into recent
    from public.messages
   where lower(email) = lower(trim(p_email))
     and created_at > now() - interval '1 hour';
  if recent >= 3 then
    raise exception 'Too many messages. Please try again later.' using errcode = 'P0001';
  end if;
  insert into public.messages (name, email, reason, body)
  values (trim(p_name), lower(trim(p_email)), p_reason, trim(p_body));
  return true;
end;
$$;
revoke all on function public.submit_message(text, text, text, text, text) from public;
grant execute on function public.submit_message(text, text, text, text, text) to anon, authenticated;

-- ── Health: what the site's capability probe calls ────────────────────────
create or replace function public.site_health()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'schema_version', (select max(version) from app.schema_version),
    'modules', json_build_object(
      'documents', (select coalesce(json_agg(key), '[]'::json) from public.site_documents),
      'projects', exists (select 1 from public.projects where status = 'published' and published_at <= now()),
      'posts', exists (select 1 from public.posts where status = 'published' and published_at <= now())
    )
  );
$$;
revoke all on function public.site_health() from public;
grant execute on function public.site_health() to anon, authenticated, service_role;

-- ── Keep-alive: a real write, callable only with the secret key ──────────
create table app.heartbeat (
  id bigint generated always as identity primary key,
  source text not null,
  pinged_at timestamptz not null default now()
);

create or replace function public.keepalive(p_source text default 'gha')
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  ts timestamptz;
begin
  insert into app.heartbeat (source) values (left(coalesce(p_source, 'unknown'), 32)) returning pinged_at into ts;
  delete from app.heartbeat where pinged_at < now() - interval '30 days';
  return ts;
end;
$$;
revoke all on function public.keepalive(text) from public, anon, authenticated;
grant execute on function public.keepalive(text) to service_role;

-- ── PersonalOS schema: locked down before any table exists ───────────────
-- Tables come in later migrations; these defaults make every one of them
-- invisible to anon from the moment it is created.
create schema if not exists os;
revoke all on schema os from public, anon;
grant usage on schema os to authenticated;
alter default privileges in schema os revoke all on tables from public, anon;
alter default privileges in schema os grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema os revoke all on functions from public, anon;
alter default privileges in schema os revoke all on sequences from public, anon;

-- Lists anything in `os` (or public content) that breaks the security rules.
-- An empty result is the only acceptable answer; CI and the admin dashboard check it.
create or replace function app.security_report()
returns table (object text, problem text)
language sql
stable
security definer
set search_path = ''
as $$
  -- os tables without RLS
  select format('%I.%I', n.nspname, c.relname), 'row level security is off'
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'os' and c.relkind = 'r' and not c.relrowsecurity
  union all
  -- os tables anon can touch
  select format('%I.%I', table_schema, table_name), 'anon has ' || privilege_type
    from information_schema.role_table_grants
   where table_schema = 'os' and grantee in ('anon', 'PUBLIC')
  union all
  -- os policies that don't go through the owner check
  select format('%I.%I', schemaname, tablename), format('policy %L does not call app.is_owner()', policyname)
    from pg_policies
   where schemaname = 'os'
     and coalesce(qual, '') not like '%is_owner()%'
  union all
  -- public tables without RLS
  select format('%I.%I', n.nspname, c.relname), 'row level security is off'
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
$$;
revoke all on function app.security_report() from public, anon, authenticated;
grant execute on function app.security_report() to service_role;
