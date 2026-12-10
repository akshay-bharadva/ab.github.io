-- ════════════════════════════════════════════════════════════════════════
-- 0002 · Rebuild the static site when published content changes.
-- Tier 4 in docs/ARCHITECTURE.md §2: a GitHub repository_dispatch starts
-- the deploy workflow, so new slugs become real static pages in minutes.
--
-- Setup (once, in the Supabase SQL editor; never commit the token):
--   select vault.create_secret('<fine-grained PAT, this repo only, Contents: write>', 'gh_dispatch_token');
--   update app.rebuild_config set repo = '<owner>/<repo>', enabled = true;
-- Without the secret, or with enabled = false, this does nothing.
-- ════════════════════════════════════════════════════════════════════════

create extension if not exists pg_net with schema extensions;

create table app.rebuild_config (
  singleton boolean primary key default true check (singleton),
  repo text check (repo ~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$'),
  enabled boolean not null default false,
  last_requested_at timestamptz
);
insert into app.rebuild_config default values;

create or replace function app.request_rebuild()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg app.rebuild_config;
  token text;
begin
  select * into cfg from app.rebuild_config;
  if not cfg.enabled or cfg.repo is null then
    return null;
  end if;
  -- Ten edits in a minute need one deploy, not ten (the workflow also cancels superseded runs).
  if cfg.last_requested_at is not null and cfg.last_requested_at > now() - interval '30 seconds' then
    return null;
  end if;
  select decrypted_secret into token from vault.decrypted_secrets where name = 'gh_dispatch_token';
  if token is null then
    return null;
  end if;
  perform net.http_post(
    url := format('https://api.github.com/repos/%s/dispatches', cfg.repo),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'portfolio-rebuild'
    ),
    body := jsonb_build_object('event_type', 'content-published', 'client_payload', jsonb_build_object('table', tg_table_name))
  );
  update app.rebuild_config set last_requested_at = now();
  return null;
end;
$$;
revoke all on function app.request_rebuild() from public, anon, authenticated;

-- Statement-level: one request per write, however many rows it touched.
create trigger projects_rebuild after insert or update or delete on public.projects
  for each statement execute function app.request_rebuild();
create trigger posts_rebuild after insert or update or delete on public.posts
  for each statement execute function app.request_rebuild();
create trigger documents_rebuild after insert or update or delete on public.site_documents
  for each statement execute function app.request_rebuild();

