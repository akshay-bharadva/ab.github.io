-- content_revision(): what a visitor's browser sees as "the site changed".
-- Each statement runs in its own transaction, so updated_at moves between them.

create function pg_temp.anon_revision() returns text language plpgsql as $$
declare r text;
begin
  perform set_config('request.jwt.claims', '{}', true);
  set local role anon;
  r := public.content_revision();
  reset role;
  return r;
end $$;
create function pg_temp.remember(name text) returns void language sql as $$
  select set_config('t.' || name, pg_temp.anon_revision(), false);
$$;
create function pg_temp.expect(name text, changed boolean, msg text) returns void language plpgsql as $$
begin
  assert (pg_temp.anon_revision() <> current_setting('t.' || name)) = changed, msg;
  perform pg_temp.remember(name);
end $$;

-- 1. Visitors can call it, and get a stable answer.
set role anon;
select public.content_revision();
reset role;
select pg_temp.remember('r');
select pg_temp.expect('r', false, 'asking twice gives the same answer');

-- 2. A draft is invisible to visitors, so it changes nothing.
insert into public.posts (slug, status, title, excerpt) values ('live-draft', 'draft', 'Draft', 'x');
select pg_temp.expect('r', false, 'a new draft does not change the revision');

-- 3. Publishing it does.
update public.posts set status = 'published', published_at = now() - interval '1 minute' where slug = 'live-draft';
select pg_temp.expect('r', true, 'publishing changes the revision');

-- 4. Editing a published post does.
update public.posts set title = 'Draft, edited' where slug = 'live-draft';
select pg_temp.expect('r', true, 'editing a published post changes the revision');

-- 5. Editing a site document does.
insert into public.site_documents (key, data) values ('now', '{"intro":"x"}')
  on conflict (key) do update set data = excluded.data;
select pg_temp.expect('r', true, 'saving a document changes the revision');

-- 6. Unpublishing and deleting do.
update public.posts set status = 'draft' where slug = 'live-draft';
select pg_temp.expect('r', true, 'unpublishing changes the revision');
update public.posts set status = 'published' where slug = 'live-draft';
select pg_temp.remember('r');
delete from public.posts where slug = 'live-draft';
select pg_temp.expect('r', true, 'deleting a published post changes the revision');

-- 7. A post scheduled for later stays invisible until its time.
insert into public.posts (slug, status, published_at, title, excerpt) values ('live-later', 'published', now() + interval '1 day', 'Later', 'x');
select pg_temp.expect('r', false, 'a scheduled post does not change the revision yet');
delete from public.posts where slug = 'live-later';
