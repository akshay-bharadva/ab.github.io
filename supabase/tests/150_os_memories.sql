-- Memories and future: owner-with-MFA only; letters stay sealed until their day.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.memories (title) values ('Private memory');
insert into os.future_letters (subject, body, open_on, written_on) values ('Sealed', 'Dear me', current_date + 365, current_date);
insert into os.looking_forward (title) values ('Private trip');

-- 1. Visitors can't reach any table.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['memories', 'future_letters', 'looking_forward'] loop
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
  assert (select count(*) from os.future_letters) = 0, 'aal1 sees no letters';
  assert (select count(*) from os.memories) = 0, 'aal1 sees no memories';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.looking_forward) = 0, 'a stranger sees nothing to look forward to';
  update os.memories set title = 'changed';
  delete from os.future_letters;
end $$;
reset role;
do $$ begin
  assert (select title from os.memories limit 1) = 'Private memory', 'a stranger could not change memories';
  assert (select count(*) from os.future_letters) = 1, 'a stranger could not delete letters';
end $$;

-- 3. The owner: bounds, sealing, links.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare m uuid; l uuid; ready uuid;
begin
  begin
    insert into os.memories (title) values ('');
    raise exception 'a memory needs a title';
  exception when check_violation then null;
  end;
  begin
    insert into os.memories (title, photo_ids) values ('x', (select array_agg(gen_random_uuid()) from generate_series(1, 21)));
    raise exception 'at most 20 photos';
  exception when check_violation then null;
  end;
  begin
    insert into os.future_letters (subject, body, open_on) values ('x', 'y', current_date);
    raise exception 'a letter opens later than it was written';
  exception when check_violation then null;
  end;

  select id into l from os.future_letters where subject = 'Sealed';
  begin
    update os.future_letters set body = 'peeked and changed' where id = l;
    raise exception 'a sealed letter cannot be rewritten';
  exception when check_violation then null;
  end;
  begin
    update os.future_letters set open_on = current_date where id = l;
    raise exception 'a letter cannot be brought forward';
  exception when check_violation then null;
  end;
  begin
    update os.future_letters set opened_at = now() where id = l;
    raise exception 'a letter cannot be opened early';
  exception when check_violation then null;
  end;

  insert into os.future_letters (subject, body, written_on, open_on) values ('Ready', 'Hello', current_date - 365, current_date) returning id into ready;
  update os.future_letters set opened_at = now() where id = ready;
  assert (select opened_at is not null from os.future_letters where id = ready), 'a letter opens on its day';

  insert into os.memories (title, day) values ('The trip', current_date) returning id into m;
  insert into os.looking_forward (title, memory_id, done_at) values ('Trip', m, now());
  delete from os.memories where id = m;
  assert (select memory_id is null from os.looking_forward where title = 'Trip'), 'deleting a memory keeps the plan';

  delete from os.future_letters where id = l;
  assert (select count(*) from os.future_letters where id = l) = 0, 'the owner can throw a letter away';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
