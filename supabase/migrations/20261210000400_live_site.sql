-- ════════════════════════════════════════════════════════════════════════
-- 0004 · Live site: one cheap question a visitor's browser can ask.
-- Design: docs/ARCHITECTURE.md §2 (tier 2 for whole pages).
--
-- content_revision() returns a fingerprint of everything public pages show:
-- every site document, and every post and project a visitor can see. The
-- build stores the fingerprint it was made from; a page compares it with
-- this answer and fetches fresh content only when they differ.
--
-- SECURITY INVOKER, so row-level security decides what counts: drafts and
-- scheduled posts are invisible to visitors and don't change the answer
-- until they go live. Publishing, editing, unpublishing and deleting all do.
-- ════════════════════════════════════════════════════════════════════════

create or replace function public.content_revision()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select md5(coalesce(string_agg(part, ',' order by part), ''))
  from (
    select 'doc:' || key || '@' || updated_at::text from public.site_documents
    union all
    select 'post:' || id::text || '@' || updated_at::text from public.posts where status = 'published'
    union all
    select 'project:' || id::text || '@' || updated_at::text from public.projects where status = 'published'
  ) s(part);
$$;
revoke all on function public.content_revision() from public;
grant execute on function public.content_revision() to anon, authenticated;

insert into app.schema_version (version, note) values (3, 'live site revision');
