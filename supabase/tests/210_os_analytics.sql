-- Analytics: anyone can count a page view, only the owner with MFA can read counts; bad input and floods are contained.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

-- 1. A visitor counts views but can't read or write the table.
select pg_temp.act('anon', '{}');
do $$ begin
  perform public.track_view('/blog/hello/', 'news.ycombinator.com');
  perform public.track_view('/blog/hello/', 'news.ycombinator.com');
  perform public.track_view('/Blog/Hello/', '');
  perform public.track_view('/', 'not a host');
  -- Dropped quietly: admin pages, odd paths, nothing at all.
  perform public.track_view('/admin/', '');
  perform public.track_view('/admin', '');
  perform public.track_view('/a/../b', '');
  perform public.track_view('https://evil.example/', '');
  perform public.track_view('/<script>', '');
  perform public.track_view(null, null);
  perform public.track_view('/' || repeat('a', 300), '');
  begin
    perform count(*) from os.site_views;
    raise exception 'anon must not read views';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into os.site_views (day, path, views) values (current_date, '/x', 1000);
    raise exception 'anon must not write views';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from app.site_view_days;
    raise exception 'anon must not read the limits';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$ begin
  assert (select views from os.site_views where path = '/blog/hello/' and referrer = 'news.ycombinator.com') = 2, 'views add up per page and referrer';
  assert (select views from os.site_views where path = '/blog/hello/' and referrer = '') = 1, 'paths are lower-cased';
  assert (select views from os.site_views where path = '/' and referrer = '') = 1, 'a bad referrer counts as direct';
  assert (select count(*) from os.site_views) = 3, format('nothing else is stored: %s', (select json_agg(v) from os.site_views v));
end $$;

-- 2. Password-only owner and another account see nothing.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.site_views) = 0, 'aal1 sees no views';
end $$;
reset role;

-- 3. The owner with MFA reads and clears, but can't make up numbers.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$ begin
  assert (select sum(views) from os.site_views) = 4, 'the owner reads the counts';
  begin
    insert into os.site_views (day, path, views) values (current_date, '/fake/', 1000);
    raise exception 'counts come only through track_view';
  exception when insufficient_privilege then null;
  end;
  begin
    update os.site_views set views = 1000;
    raise exception 'counts cannot be edited';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 4. Limits: 300 different rows a day, then "(other)"; 20,000 views a day.
do $$ begin
  for i in 1..400 loop
    perform public.track_view('/made-up-' || i || '/', '');
  end loop;
  assert (select count(*) from os.site_views where day = (now() at time zone 'utc')::date) = 301, format('rows are capped: %s', (select count(*) from os.site_views));
  assert (select views from os.site_views where path = '(other)') = 103, format('the rest is counted together: %s', (select views from os.site_views where path = '(other)'));
  perform public.track_view('/blog/hello/', 'news.ycombinator.com');
  assert (select views from os.site_views where path = '/blog/hello/' and referrer = 'news.ycombinator.com') = 3, 'known rows still count past the cap';
  update app.site_view_days set total = 20000;
  perform public.track_view('/blog/hello/', 'news.ycombinator.com');
  assert (select views from os.site_views where path = '/blog/hello/' and referrer = 'news.ycombinator.com') = 3, 'views past the daily limit are not counted';
end $$;

-- 5. Old rows go after two years.
insert into os.site_views (day, path, views) values (current_date - 800, '/old/', 5);
delete from app.site_view_days where day = (now() at time zone 'utc')::date;
do $$ begin
  perform public.track_view('/', '');
  assert (select count(*) from os.site_views where path = '/old/') = 0, 'views older than two years are removed';
end $$;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
