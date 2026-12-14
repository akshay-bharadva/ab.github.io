-- People and Boundaries: owner-with-MFA only; values bounded; links behave.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.people (name) values ('Private person');
insert into os.interactions (person_id) select id from os.people;
insert into os.boundaries (title) values ('Private boundary');
insert into os.boundary_logs (title, response) values ('Private boundary', 'held');

-- 1. Visitors can't reach any table.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['people', 'interactions', 'boundaries', 'boundary_logs'] loop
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
  assert (select count(*) from os.people) = 0, 'aal1 sees no people';
  assert (select count(*) from os.interactions) = 0, 'aal1 sees no interactions';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.boundary_logs) = 0, 'a stranger sees no boundary logs';
  update os.people set name = 'changed';
  delete from os.boundaries;
end $$;
reset role;
do $$ begin
  assert (select name from os.people limit 1) = 'Private person', 'a stranger could not change people';
  assert (select count(*) from os.boundaries) = 1, 'a stranger could not delete boundaries';
end $$;

-- 3. The owner: values bounded, links behave.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare p uuid; b uuid;
begin
  begin
    insert into os.people (name, birth_month, birth_day) values ('x', 2, 30);
    raise exception '30 February is refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.people (name, birth_year) values ('x', 1990);
    raise exception 'a birth year needs a birthday';
  exception when check_violation then null;
  end;
  begin
    insert into os.people (name, contact) values ('x', 'javascript:alert(1)');
    raise exception 'script links are refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.interactions (person_id, feeling) select id, 2 from os.people limit 1;
    raise exception 'feelings are -1..1';
  exception when check_violation then null;
  end;
  begin
    insert into os.boundary_logs (title, response) values ('x', 'caved');
    raise exception 'unknown responses are refused';
  exception when check_violation then null;
  end;

  insert into os.people (name, birth_month, birth_day) values ('Leap', 2, 29) returning id into p;
  insert into os.interactions (person_id, feeling, initiated) values (p, 1, 'them');
  insert into os.boundaries (title) values ('No work after 7') returning id into b;
  insert into os.boundary_logs (boundary_id, title, person_id, response) values (b, 'No work after 7', p, 'partly');
  delete from os.people where id = p;
  assert (select count(*) from os.interactions where person_id = p) = 0, 'a person takes their interactions';
  assert (select person_id is null from os.boundary_logs where boundary_id = b), 'a boundary log outlives the person';
  delete from os.boundaries where id = b;
  assert (select boundary_id is null and title = 'No work after 7' from os.boundary_logs where response = 'partly'), 'a boundary log outlives the boundary';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
