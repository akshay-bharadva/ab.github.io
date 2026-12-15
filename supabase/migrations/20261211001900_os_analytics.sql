-- ════════════════════════════════════════════════════════════════════════
-- 0022 · Analytics: site page views. Design: docs/ARCHITECTURE.md §11.
--
-- Cookieless and anonymous: no IP, no user agent, no visitor id, nothing
-- that could follow one person from page to page. The public site calls
-- track_view(path, referrer host) once per page; it adds one to a daily
-- counter. So the table holds a row per day, page and referring site, never
-- a row per visit, and can't be used to reconstruct anyone's visit.
--
-- Anyone can call track_view (that's the point), so it limits itself:
-- * bad input is dropped silently (no error tells a script what to fix);
-- * at most 20,000 views a day are counted;
-- * at most 300 different page/referrer rows a day; past that, views go to
--   one "(other)" row, so a flood of made-up addresses can't fill the
--   database;
-- * rows older than two years are removed.
-- Only the owner (with MFA) can read the counts. Life insights need no
-- table: the admin works them out in the browser from existing data.
-- ════════════════════════════════════════════════════════════════════════

create table os.site_views (
  day date not null,
  path text not null check (path = '(other)' or (path ~ '^/[a-z0-9._~/-]{0,199}$' and path !~ '\.\.')),
  -- The referring site's host name only ('' = direct, a bookmark, or another page of this site).
  referrer text not null default '' check (referrer = '' or (referrer ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' and char_length(referrer) <= 100)),
  views int not null default 0 check (views >= 0),
  primary key (day, path, referrer)
);

alter table os.site_views enable row level security;
create policy owner_all on os.site_views for all to authenticated using (app.is_owner()) with check (app.is_owner());
revoke all on os.site_views from public, anon, authenticated;
-- Read and clear only: counts come in through track_view alone.
grant select, delete on os.site_views to authenticated;

-- Per-day totals for the limits. Not exposed: app isn't in the API.
create table app.site_view_days (
  day date primary key,
  total int not null default 0,
  rows int not null default 0
);
alter table app.site_view_days enable row level security;
revoke all on app.site_view_days from public, anon, authenticated;

create or replace function public.track_view(p_path text, p_referrer text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d date := (now() at time zone 'utc')::date;
  v_path text := lower(coalesce(p_path, ''));
  v_ref text := lower(coalesce(p_referrer, ''));
  c app.site_view_days;
begin
  if char_length(v_path) > 200 or v_path !~ '^/[a-z0-9._~/-]{0,199}$' or v_path ~ '\.\.' or v_path ~ '^/admin(/|$)' then
    return;
  end if;
  if char_length(v_ref) > 100 or v_ref !~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' then
    v_ref := '';
  end if;

  insert into app.site_view_days as s (day, total) values (d, 1)
  on conflict (day) do update set total = s.total + 1
  returning * into c;
  if c.total = 1 then
    -- First view of a new day: tidy up anything past two years.
    delete from os.site_views where day < d - 730;
    delete from app.site_view_days where day < d - 730;
  end if;
  if c.total > 20000 then
    return;
  end if;

  update os.site_views set views = views + 1 where day = d and path = v_path and referrer = v_ref;
  if found then
    return;
  end if;
  if c.rows >= 300 then
    v_path := '(other)';
    v_ref := '';
  else
    update app.site_view_days set rows = rows + 1 where day = d;
  end if;
  insert into os.site_views as v (day, path, referrer, views) values (d, v_path, v_ref, 1)
  on conflict (day, path, referrer) do update set views = v.views + 1;
end;
$$;
revoke all on function public.track_view(text, text) from public;
grant execute on function public.track_view(text, text) to anon, authenticated;

insert into app.schema_version (version, note) values (22, 'analytics: site views');
