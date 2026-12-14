-- Whiteboard and Mind maps: owner-with-MFA only; sizes capped.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.boards (title) values ('Private board');
insert into os.mindmaps (title, nodes) values ('Private map', '[{"id":"r","text":"Private","parent":null,"order":0}]');

-- 1. Visitors can't reach either table.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['boards', 'mindmaps'] loop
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
  assert (select count(*) from os.boards) = 0, 'aal1 sees no boards';
  assert (select count(*) from os.mindmaps) = 0, 'aal1 sees no maps';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  update os.boards set title = 'changed';
  delete from os.mindmaps;
end $$;
reset role;
do $$ begin
  assert (select title from os.boards limit 1) = 'Private board', 'a stranger could not change boards';
  assert (select count(*) from os.mindmaps) = 1, 'a stranger could not delete maps';
end $$;

-- 3. The owner: shapes and sizes enforced.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$ begin
  begin
    insert into os.boards (scene) values ('[]');
    raise exception 'a scene is an object';
  exception when check_violation then null;
  end;
  begin
    insert into os.boards (scene) values (jsonb_build_object('elements', '[]'::jsonb, 'pad', repeat('x', 5000001)));
    raise exception 'a scene is at most 5 MB';
  exception when check_violation then null;
  end;
  begin
    insert into os.mindmaps (nodes) values ((select jsonb_agg(jsonb_build_object('id', i::text)) from generate_series(1, 2001) i));
    raise exception 'at most 2000 nodes';
  exception when check_violation then null;
  end;
  begin
    insert into os.mindmaps (nodes) values ('{}');
    raise exception 'nodes are an array';
  exception when check_violation then null;
  end;
  insert into os.boards (title, scene) values ('Plan', '{"elements": [{"type": "rectangle"}], "appState": {"viewBackgroundColor": "#fff"}}');
  assert (select jsonb_array_length(scene -> 'elements') from os.boards where title = 'Plan') = 1, 'the owner saves drawings';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
