-- Urges: owner-with-MFA only; values bounded; links behave.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.urges (name) values ('Private urge');
insert into os.urge_plans (urge_id, if_text, then_text) select id, 'if', 'then' from os.urges;
insert into os.urge_logs (urge_id, before) select id, 7 from os.urges;

-- 1. Visitors can't reach any table.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['urges', 'urge_plans', 'urge_logs'] loop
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
  assert (select count(*) from os.urges) = 0, 'aal1 sees no urges';
  assert (select count(*) from os.urge_logs) = 0, 'aal1 sees no urge logs';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.urge_plans) = 0, 'a stranger sees no plans';
  update os.urges set name = 'changed';
  delete from os.urge_logs;
end $$;
reset role;
do $$ begin
  assert (select name from os.urges limit 1) = 'Private urge', 'a stranger could not change urges';
  assert (select count(*) from os.urge_logs) = 1, 'a stranger could not delete logs';
end $$;

-- 3. The owner: values bounded, links behave.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare u uuid; p uuid;
begin
  begin
    insert into os.urges (name, goal) values ('x', 'never');
    raise exception 'unknown goals are refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.urge_logs (urge_id, before) select id, 11 from os.urges limit 1;
    raise exception 'strength is 0..10';
  exception when check_violation then null;
  end;
  begin
    insert into os.urge_plans (urge_id, if_text, then_text) select id, '', 'walk' from os.urges limit 1;
    raise exception 'a plan needs its if';
  exception when check_violation then null;
  end;

  insert into os.urges (name) values ('Scrolling') returning id into u;
  insert into os.urge_plans (urge_id, if_text, then_text) values (u, 'in bed', 'phone in the kitchen') returning id into p;
  insert into os.urge_logs (urge_id, before, after, plan_id) values (u, 8, 3, p);
  delete from os.urge_plans where id = p;
  assert (select plan_id is null from os.urge_logs where urge_id = u), 'a log outlives its plan';
  delete from os.urges where id = u;
  assert (select count(*) from os.urge_logs where urge_id = u) = 0, 'an urge takes its logs';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
