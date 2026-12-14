-- Mind: owner-with-MFA only; values bounded; links can't run script.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.checkins (day, mood, note) values ('2026-12-01', 2, 'Private');
insert into os.mind_entries (kind, thought) values ('pass', 'Private thought');
insert into os.worries (text) values ('Private worry');
insert into os.support_contacts (name, detail) values ('Friend', '+44 7000 000000');

-- 1. Visitors can't reach any Mind table.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['checkins', 'mind_entries', 'worries', 'support_contacts'] loop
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
  assert (select count(*) from os.checkins) = 0, 'aal1 sees no check-ins';
  assert (select count(*) from os.mind_entries) = 0, 'aal1 sees no entries';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.worries) = 0, 'a stranger sees no worries';
  update os.checkins set note = 'changed';
  delete from os.support_contacts;
end $$;
reset role;
do $$ begin
  assert (select note from os.checkins limit 1) = 'Private', 'a stranger could not change check-ins';
  assert (select count(*) from os.support_contacts) = 1, 'a stranger could not delete contacts';
end $$;

-- 3. The owner: values are bounded.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare w uuid;
begin
  assert (select count(*) from os.checkins) = 1, 'the owner sees check-ins';
  begin
    insert into os.checkins (day, mood) values ('2026-12-01', 4);
    raise exception 'one check-in per day';
  exception when unique_violation then null;
  end;
  begin
    insert into os.checkins (day, mood) values ('2026-12-02', 6);
    raise exception 'mood is 1–5';
  exception when check_violation then null;
  end;
  begin
    insert into os.mind_entries (kind) values ('diagnosis');
    raise exception 'unknown tool kinds are refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.mind_entries (kind, data) values ('pass', '[1,2]');
    raise exception 'data must be an object';
  exception when check_violation then null;
  end;
  begin
    insert into os.mind_entries (kind, before) values ('pass', 101);
    raise exception 'ratings are 0–100';
  exception when check_violation then null;
  end;
  begin
    insert into os.support_contacts (name, detail) values ('x', 'javascript:alert(1)');
    raise exception 'a script link must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.worries (text, status) values ('x', 'let_go');
    raise exception 'a resolved worry needs resolved_at';
  exception when check_violation then null;
  end;

  -- A kept worry links to its task; deleting the task keeps the worry.
  insert into os.tasks (title) values ('Call the bank') returning id into w;
  update os.worries set status = 'kept', resolved_at = now(), task_id = w where text = 'Private worry';
  delete from os.tasks where id = w;
  assert (select status from os.worries limit 1) = 'kept' and (select task_id from os.worries limit 1) is null, 'the worry outlives its task';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
