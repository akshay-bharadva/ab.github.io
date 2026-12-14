-- Library: owner-with-MFA only; safe links; dates follow status; highlights go with their source.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.sources (title) values ('Private book');

-- 1. Visitors can't reach either table.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['sources', 'highlights'] loop
    begin
      execute format('select count(*) from os.%I', t);
      raise exception 'anon must not read os.%', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;
reset role;

-- 2. Password-only owner and another account see nothing.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.sources) = 0, 'aal1 sees no sources';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.sources) = 0, 'stranger sees no sources';
  begin
    insert into os.highlights (source_id, quote) select id, 'x' from os.sources limit 1;
    -- nothing selected, so nothing inserted; and a direct insert is refused:
    insert into os.sources (title) values ('Sneaky');
    raise exception 'stranger must not add sources';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 3. The owner with MFA.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare s uuid; r os.sources;
begin
  insert into os.sources (title, author, url) values ('Thinking in Systems', 'Donella Meadows', 'https://example.com/book') returning id into s;
  select * into r from os.sources where id = s;
  assert r.started_on is null and r.finished_on is null, 'want has no dates';
  update os.sources set status = 'reading' where id = s;
  select * into r from os.sources where id = s;
  assert r.started_on = current_date and r.finished_on is null, 'reading stamps the start';
  update os.sources set status = 'done', rating = 5 where id = s;
  select * into r from os.sources where id = s;
  assert r.finished_on = current_date and r.started_on = current_date, 'done stamps the finish';
  update os.sources set started_on = '2026-01-02' where id = s;
  assert (select started_on from os.sources where id = s) = '2026-01-02', 'dates set by hand are kept';

  begin
    insert into os.sources (title, url) values ('Bad', 'javascript:alert(1)');
    raise exception 'javascript: links must be refused';
  exception when check_violation then null;
  end;
  begin
    update os.sources set rating = 6 where id = s;
    raise exception 'rating 6 must be refused';
  exception when check_violation then null;
  end;
  begin
    update os.sources set finished_on = '2025-01-01' where id = s;
    raise exception 'finishing before starting must be refused';
  exception when check_violation then null;
  end;

  insert into os.highlights (source_id, quote, location) values (s, 'A system is more than the sum of its parts.', 'p. 11');
  delete from os.sources where id = s;
  assert (select count(*) from os.highlights where source_id = s) = 0, 'highlights go with their source';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
