-- Habits: owner-with-MFA only, one log per habit per day, logs go with their habit.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.habits (id, name) values ('00000000-0000-0000-0000-0000000000b1', 'Private habit');
insert into os.habit_logs (habit_id, day) values ('00000000-0000-0000-0000-0000000000b1', current_date);

-- 1. Visitors can't reach either table.
select pg_temp.act('anon', '{}');
do $$ begin
  begin
    perform count(*) from os.habits;
    raise exception 'anon must not read os.habits';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from os.habit_logs;
    raise exception 'anon must not read os.habit_logs';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 2. Password-only owner and another account: nothing, and no writes.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.habits) = 0, 'aal1 sees no habits';
  assert (select count(*) from os.habit_logs) = 0, 'aal1 sees no logs';
  begin
    insert into os.habit_logs (habit_id, day) values ('00000000-0000-0000-0000-0000000000b1', current_date - 1);
    raise exception 'aal1 must not log habits';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.habits) = 0, 'stranger sees no habits';
  delete from os.habit_logs;
end $$;
reset role;
do $$ begin
  assert (select count(*) from os.habit_logs) = 1, 'stranger could not delete logs';
end $$;

-- 3. The owner with MFA: works, with the data rules enforced.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare h uuid;
begin
  insert into os.habits (name, cadence, times_per_week, target, unit) values ('Water', 'daily', 3, 8, 'glasses') returning id into h;
  insert into os.habit_logs (habit_id, day, value) values (h, current_date, 3);
  -- Logging the same day again updates it (the app upserts on habit + day).
  insert into os.habit_logs (habit_id, day, value) values (h, current_date, 5)
    on conflict (habit_id, day) do update set value = excluded.value;
  assert (select value from os.habit_logs where habit_id = h and day = current_date) = 5, 'upsert updates the day';
  begin
    insert into os.habit_logs (habit_id, day, value) values (h, current_date, 1);
    raise exception 'two logs for one day must be refused';
  exception when unique_violation then null;
  end;
  begin
    insert into os.habits (name, times_per_week) values ('Bad', 8);
    raise exception 'times_per_week 8 must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.habit_logs (habit_id, day, value) values (h, current_date - 1, 0);
    raise exception 'a zero log must be refused (delete instead)';
  exception when check_violation then null;
  end;
  delete from os.habits where id = h;
  assert (select count(*) from os.habit_logs where habit_id = h) = 0, 'logs go with their habit';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
