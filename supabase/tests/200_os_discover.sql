-- Discover: owner-with-MFA only; the fetcher's key gets functions, not tables; refetches never duplicate or un-read.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.feeds (url) values ('https://example.com/feed.xml');
insert into os.try_list (title) values ('Private plan');

-- 1. Visitors can't reach any table or the fetcher's functions.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['feeds', 'feed_items', 'try_list'] loop
    begin
      execute format('select count(*) from os.%I', t);
      raise exception 'anon must not read os.%', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform public.feeds_to_fetch();
    raise exception 'anon must not list feeds';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 2. Password-only owner and another account see and change nothing; nor can they call the fetcher's functions.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.feeds) = 0, 'aal1 sees no feeds';
  assert (select count(*) from os.try_list) = 0, 'aal1 sees no plans';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  update os.try_list set title = 'changed';
  delete from os.feeds;
  begin
    perform public.feed_result(gen_random_uuid(), '[]', '{}', '');
    raise exception 'a signed-in account must not store feed results';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  assert (select title from os.try_list limit 1) = 'Private plan', 'a stranger could not change plans';
  assert (select count(*) from os.feeds) = 1, 'a stranger could not delete feeds';
end $$;

-- 3. The fetcher: functions only, no tables.
select pg_temp.act('service_role', '{"role":"service_role"}');
do $$
declare f uuid; n int;
begin
  begin
    perform count(*) from os.feed_items;
    raise exception 'the fetcher must not read tables directly';
  exception when insufficient_privilege then null;
  end;
  select id into f from public.feeds_to_fetch() limit 1;
  n := public.feed_result(f, '[
    {"guid": "a", "url": "https://example.com/a", "title": "First", "summary": "One", "published_at": "2026-12-01T10:00:00Z"},
    {"guid": "b", "url": "javascript:alert(1)", "title": "Bad link", "published_at": "not a date"},
    {"guid": "", "title": "No guid"}
  ]', '{"title": "Example", "site_url": "https://example.com/", "etag": "\"v1\""}', '');
  assert n = 2, format('two items added (the one without a guid skipped), got %s', n);
end $$;
reset role;
do $$ begin
  assert (select url is null and published_at is null from os.feed_items where guid = 'b'), 'a bad link and date are dropped, not the item';
  assert (select title = 'Example' and etag = '"v1"' and error = '' from os.feeds), 'feed details are stored';
end $$;

-- The owner reads one; a refetch neither duplicates nor un-reads it.
update os.feed_items set read_at = now() where guid = 'a';
select pg_temp.act('service_role', '{"role":"service_role"}');
do $$
declare f uuid;
begin
  select id into f from public.feeds_to_fetch() limit 1;
  assert public.feed_result(f, '[{"guid": "a", "title": "First, edited"}, {"guid": "c", "title": "Third"}]', '{"title": "Renamed"}', '') = 1, 'only the new item is added';
  perform public.feed_result(f, '[]', '{}', 'HTTP 500');
end $$;
reset role;
do $$ begin
  assert (select count(*) from os.feed_items) = 3, 'no duplicates';
  assert (select read_at is not null and title = 'First' from os.feed_items where guid = 'a'), 'read state and text are kept';
  assert (select title = 'Example' and error = 'HTTP 500' from os.feeds), 'a set title stays; errors are recorded';
end $$;

-- Pruning keeps saved items.
update os.feed_items set published_at = now() - interval '200 days', created_at = now() - interval '200 days';
update os.feed_items set saved_at = now() where guid = 'c';
select pg_temp.act('service_role', '{"role":"service_role"}');
do $$ begin
  assert public.feeds_prune() = 2, 'old unsaved items go';
end $$;
reset role;
do $$ begin
  assert (select array_agg(guid) from os.feed_items) = array['c'], 'saved items stay';
end $$;

-- 4. The owner: bounds and links.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare m uuid; t uuid; s uuid;
begin
  begin
    insert into os.feeds (url) values ('file:///etc/passwd');
    raise exception 'only web feeds';
  exception when check_violation then null;
  end;
  begin
    insert into os.feeds (url) values ('https://example.com/feed.xml');
    raise exception 'a feed is added once';
  exception when unique_violation then null;
  end;
  begin
    insert into os.try_list (title, status) values ('x', 'done');
    raise exception 'done needs a day';
  exception when check_violation then null;
  end;
  begin
    insert into os.try_list (title, kind) values ('x', 'party');
    raise exception 'unknown kinds are refused';
  exception when check_violation then null;
  end;
  insert into os.memories (title) values ('Tried it') returning id into m;
  insert into os.try_list (title, status, done_on, memory_id) values ('Climbing', 'done', current_date, m) returning id into t;
  delete from os.memories where id = m;
  assert (select memory_id is null from os.try_list where id = t), 'a plan outlives its memory';
  insert into os.sources (kind, title) values ('article', 'Saved') returning id into s;
  update os.feed_items set source_id = s;
  delete from os.sources where id = s;
  assert (select source_id is null from os.feed_items limit 1), 'an item outlives its Library entry';
  delete from os.feeds;
  assert (select count(*) from os.feed_items) = 0, 'a feed takes its items';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
