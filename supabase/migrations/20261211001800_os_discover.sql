-- ════════════════════════════════════════════════════════════════════════
-- 0021 · PersonalOS: Discover. Design: docs/ARCHITECTURE.md §11.
--
-- feeds / feed_items: an RSS and Atom reader. Browsers can't fetch most
--   feeds (no CORS), so a scheduled GitHub Action (scripts/fetch-feeds.mts,
--   .github/workflows/feeds.yml) fetches them with the secret key. Like the
--   reminders sender, that key gets no table access: only the three
--   functions below, which do exactly what fetching needs. Items are
--   unique per feed by guid, so a refetch never duplicates or un-reads one.
--   Saved items are kept; others are pruned after 120 days by the fetcher.
-- try_list: places, food, experiences and hobbies to try, with notes;
--   done ones can become a Memory.
-- Owner with MFA only, like every os table.
-- ════════════════════════════════════════════════════════════════════════

create table os.feeds (
  id uuid primary key default gen_random_uuid(),
  -- A feed, or a web page the fetcher looks for a feed link in.
  url text not null unique check (url ~ '^https?://[^\s]+$' and char_length(url) <= 2000),
  title text not null default '' check (char_length(title) <= 300),
  site_url text check (site_url ~ '^https?://[^\s]+$' and char_length(site_url) <= 2000),
  folder text not null default '' check (char_length(folder) <= 60),
  etag text check (char_length(etag) <= 500),
  last_modified text check (char_length(last_modified) <= 100),
  last_fetched_at timestamptz,
  last_ok_at timestamptz,
  error text not null default '' check (char_length(error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table os.feed_items (
  id uuid primary key default gen_random_uuid(),
  feed_id uuid not null references os.feeds (id) on delete cascade,
  guid text not null check (char_length(guid) between 1 and 1000),
  url text check (url ~ '^https?://[^\s]+$' and char_length(url) <= 2000),
  title text not null default '' check (char_length(title) <= 500),
  author text not null default '' check (char_length(author) <= 200),
  -- Plain text: the fetcher strips HTML, so nothing from a feed is ever rendered as markup.
  summary text not null default '' check (char_length(summary) <= 2000),
  published_at timestamptz,
  read_at timestamptz,
  saved_at timestamptz,
  source_id uuid references os.sources (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (feed_id, guid)
);
create index feed_items_published on os.feed_items (published_at desc nulls last);

create table os.try_list (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  kind text not null default 'other' check (kind in ('place', 'food', 'experience', 'hobby', 'other')),
  where_text text not null default '' check (char_length(where_text) <= 200),
  url text check (url ~ '^https?://[^\s]+$' and char_length(url) <= 2000),
  notes text not null default '' check (char_length(notes) <= 5000),
  status text not null default 'want' check (status in ('want', 'done')),
  done_on date,
  memory_id uuid references os.memories (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint try_done_on check ((status = 'done') = (done_on is not null))
);

create trigger feeds_touch before update on os.feeds for each row execute function app.touch_updated_at();
create trigger feed_items_touch before update on os.feed_items for each row execute function app.touch_updated_at();
create trigger try_list_touch before update on os.try_list for each row execute function app.touch_updated_at();

alter table os.feeds enable row level security;
alter table os.feed_items enable row level security;
alter table os.try_list enable row level security;
create policy owner_all on os.feeds for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.feed_items for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.try_list for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.feeds, os.feed_items, os.try_list from public, anon;
grant select, insert, update, delete on os.feeds, os.feed_items, os.try_list to authenticated;

-- ── For the fetcher (secret key / service_role) only ──────────────────────

-- What to fetch, with the validators for a conditional request.
create function public.feeds_to_fetch()
returns table (id uuid, url text, etag text, last_modified text)
language sql stable security definer set search_path = '' as $$
  select f.id, f.url, f.etag, f.last_modified from os.feeds f order by f.last_fetched_at nulls first limit 200;
$$;

-- One fetch's result. p_items: [{guid, url, title, author, summary, published_at}],
-- added unless already there (read and saved state is never touched).
-- p_meta: {title, site_url, etag, last_modified, url}; url when a page led to its feed.
-- p_error: non-empty when the fetch failed (nothing else changes then but the time).
create function public.feed_result(p_id uuid, p_items jsonb, p_meta jsonb, p_error text)
returns int
language plpgsql security definer set search_path = '' as $$
declare added int := 0;
begin
  if p_error <> '' then
    update os.feeds set last_fetched_at = now(), error = left(p_error, 500) where id = p_id;
    return 0;
  end if;
  update os.feeds set
    last_fetched_at = now(),
    last_ok_at = now(),
    error = '',
    -- Follow a page to its feed, unless another feed already has that address.
    url = case
      when coalesce(p_meta ->> 'url', '') ~ '^https?://[^\s]+$' and char_length(p_meta ->> 'url') <= 2000
        and not exists (select 1 from os.feeds o where o.url = p_meta ->> 'url' and o.id <> p_id)
      then p_meta ->> 'url' else url end,
    title = case when title = '' then left(coalesce(p_meta ->> 'title', ''), 300) else title end,
    site_url = case when coalesce(p_meta ->> 'site_url', '') ~ '^https?://[^\s]+$' and char_length(p_meta ->> 'site_url') <= 2000 then p_meta ->> 'site_url' else site_url end,
    etag = left(p_meta ->> 'etag', 500),
    last_modified = left(p_meta ->> 'last_modified', 100)
  where id = p_id;
  if not found then return 0; end if;
  insert into os.feed_items (feed_id, guid, url, title, author, summary, published_at)
  -- A bad link drops the link, not the item (or the whole batch).
  select p_id, left(i ->> 'guid', 1000), case when coalesce(i ->> 'url', '') ~ '^https?://[^\s]+$' and char_length(i ->> 'url') <= 2000 then i ->> 'url' end, left(coalesce(i ->> 'title', ''), 500), left(coalesce(i ->> 'author', ''), 200), left(coalesce(i ->> 'summary', ''), 2000),
    case when coalesce(i ->> 'published_at', '') ~ '^\d{4}-\d{2}-\d{2}T' then (i ->> 'published_at')::timestamptz end
  from jsonb_array_elements(coalesce(p_items, '[]')) as i
  where coalesce(i ->> 'guid', '') <> ''
  limit 200
  on conflict (feed_id, guid) do nothing;
  get diagnostics added = row_count;
  return added;
end $$;

-- Unsaved items older than 120 days go; so does anything past the newest 500 per feed.
create function public.feeds_prune()
returns int
language plpgsql security definer set search_path = '' as $$
declare gone int;
begin
  delete from os.feed_items i
  where i.saved_at is null and i.source_id is null and (
    coalesce(i.published_at, i.created_at) < now() - interval '120 days'
    or i.id in (
      select x.id from (
        select fi.id, row_number() over (partition by fi.feed_id order by coalesce(fi.published_at, fi.created_at) desc) as n
        from os.feed_items fi
      ) x where x.n > 500
    )
  );
  get diagnostics gone = row_count;
  return gone;
end $$;

revoke all on function public.feeds_to_fetch(), public.feed_result(uuid, jsonb, jsonb, text), public.feeds_prune() from public, anon, authenticated;
grant execute on function public.feeds_to_fetch(), public.feed_result(uuid, jsonb, jsonb, text), public.feeds_prune() to service_role;

insert into app.schema_version (version, note) values (21, 'personal os: discover');
