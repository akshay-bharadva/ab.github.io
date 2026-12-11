-- Calendar: owner-with-MFA only; event times and repeat rules are checked; deletes cascade.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.calendars (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Private');
insert into os.events (calendar_id, title, starts_at, ends_at) values ('00000000-0000-0000-0000-0000000000c1', 'Doctor', now(), now() + interval '1 hour');

-- 1. Visitors can't reach any calendar table.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['calendars', 'events', 'event_exceptions'] loop
    begin
      execute format('select count(*) from os.%I', t);
      raise exception 'anon must not read os.%', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;
reset role;

-- 2. Password-only owner and another account see and change nothing.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.events) = 0, 'aal1 sees no events';
  begin
    insert into os.calendars (name) values ('Sneaky');
    raise exception 'aal1 must not create calendars';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.calendars) = 0, 'stranger sees no calendars';
  update os.events set title = 'changed';
end $$;
reset role;
do $$ begin
  assert (select title from os.events limit 1) = 'Doctor', 'stranger could not change events';
end $$;

-- 3. The owner with MFA.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare c uuid; e uuid;
begin
  insert into os.calendars (name) values ('Home') returning id into c;
  insert into os.events (calendar_id, title, all_day, start_on, end_on, rrule)
    values (c, 'Birthday', true, '2026-03-14', '2026-03-14', 'FREQ=YEARLY') returning id into e;
  insert into os.events (calendar_id, title, starts_at, ends_at, rrule)
    values (c, 'Standup', '2026-12-07 09:00+00', '2026-12-07 09:15+00', 'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR;UNTIL=20270630');
  insert into os.event_exceptions (event_id, occurrence_on) values (e, '2027-03-14');
  begin
    insert into os.event_exceptions (event_id, occurrence_on) values (e, '2027-03-14');
    raise exception 'the same skip twice must be refused';
  exception when unique_violation then null;
  end;
  begin
    insert into os.events (calendar_id, title, starts_at, ends_at) values (c, 'Backwards', now(), now() - interval '1 minute');
    raise exception 'an event ending before it starts must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.events (calendar_id, title, all_day, starts_at, ends_at) values (c, 'Half', true, now(), now() + interval '1 hour');
    raise exception 'an all-day event needs dates, not times';
  exception when check_violation then null;
  end;
  begin
    insert into os.events (calendar_id, title, starts_at, ends_at, rrule) values (c, 'Odd', now(), now() + interval '1 hour', 'FREQ=HOURLY');
    raise exception 'unsupported repeat rules must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.events (calendar_id, title, starts_at, ends_at, rrule) values (c, 'Odd', now(), now() + interval '1 hour', 'FREQ=DAILY;X-EVIL=1');
    raise exception 'unknown rule parts must be refused';
  exception when check_violation then null;
  end;
  delete from os.calendars where id = c;
  assert (select count(*) from os.events where calendar_id = c) = 0, 'events go with their calendar';
  assert (select count(*) from os.event_exceptions where event_id = e) = 0, 'skips go with their event';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
