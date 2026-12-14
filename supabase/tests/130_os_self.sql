-- Mind, growing: owner-with-MFA only; values bounded; links survive deletes.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.self_talk (harsh, kind) values ('Private', 'Be gentle');
insert into os.good_things (text) values ('Private good thing');
insert into os.treats (name) values ('Private treat');
insert into os.life_values (name) values ('Kindness');

-- 1. Visitors can't reach any table.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['self_talk', 'good_things', 'treats', 'treat_logs', 'life_values', 'identities'] loop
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
  assert (select count(*) from os.self_talk) = 0, 'aal1 sees no self-talk';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.good_things) = 0, 'a stranger sees no good things';
  update os.self_talk set kind = 'changed';
  delete from os.treats;
end $$;
reset role;
do $$ begin
  assert (select kind from os.self_talk limit 1) = 'Be gentle', 'a stranger could not change self-talk';
  assert (select count(*) from os.treats) = 1, 'a stranger could not delete treats';
end $$;

-- 3. The owner: values bounded, links survive deletes.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare t uuid; v uuid; h uuid;
begin
  begin
    insert into os.self_talk (kind) values ('');
    raise exception 'a kind phrase is required';
  exception when check_violation then null;
  end;
  begin
    insert into os.good_things (kind, text) values ('brag', 'x');
    raise exception 'unknown kinds are refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.treats (name, cost) values ('x', 3);
    raise exception 'cost is 0–2';
  exception when check_violation then null;
  end;

  select id into t from os.treats limit 1;
  insert into os.treat_logs (treat_id, name) values (t, 'Private treat');
  delete from os.treats where id = t;
  assert (select treat_id from os.treat_logs limit 1) is null and (select name from os.treat_logs limit 1) = 'Private treat', 'the log outlives its treat';

  select id into v from os.life_values limit 1;
  insert into os.habits (name) values ('Walk') returning id into h;
  insert into os.identities (statement, value_id, habit_id) values ('moves every day', v, h);
  delete from os.life_values where id = v;
  delete from os.habits where id = h;
  assert (select value_id is null and habit_id is null from os.identities limit 1), 'an identity outlives its value and habit';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
