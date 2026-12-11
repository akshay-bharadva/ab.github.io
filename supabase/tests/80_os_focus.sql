-- Focus: owner-with-MFA only; one running session; sane times; tasks can go.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.focus_sessions (planned_min, started_at, ended_at) values (25, now() - interval '1 hour', now() - interval '35 minutes');

-- 1. Visitors can't reach it.
select pg_temp.act('anon', '{}');
do $$ begin
  begin
    perform count(*) from os.focus_sessions;
    raise exception 'anon must not read os.focus_sessions';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 2. Password-only owner and another account see nothing.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.focus_sessions) = 0, 'aal1 sees no sessions';
  begin
    insert into os.focus_sessions (planned_min) values (25);
    raise exception 'aal1 must not start sessions';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.focus_sessions) = 0, 'stranger sees no sessions';
end $$;
reset role;

-- 3. The owner with MFA.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare t uuid; s uuid;
begin
  insert into os.tasks (title) values ('Write the report') returning id into t;
  insert into os.focus_sessions (task_id, planned_min) values (t, 25) returning id into s;
  begin
    insert into os.focus_sessions (planned_min) values (50);
    raise exception 'a second running session must be refused';
  exception when unique_violation then null;
  end;
  begin
    update os.focus_sessions set ended_at = started_at - interval '1 minute' where id = s;
    raise exception 'ending before the start must be refused';
  exception when check_violation then null;
  end;
  begin
    update os.focus_sessions set ended_at = started_at + interval '25 hours' where id = s;
    raise exception 'a session over 24 hours must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.focus_sessions (planned_min, ended_at) values (0, now() + interval '1 minute');
    raise exception 'planned_min 0 must be refused';
  exception when check_violation then null;
  end;
  update os.focus_sessions set ended_at = started_at + interval '25 minutes' where id = s;
  insert into os.focus_sessions (planned_min) values (50); -- the next one can start now
  delete from os.tasks where id = t;
  assert (select task_id from os.focus_sessions where id = s) is null, 'sessions keep their time when the task goes';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
