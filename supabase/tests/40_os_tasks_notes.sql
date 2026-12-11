-- PersonalOS tables: only the MFA-verified owner can see or change anything.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

-- Fixtures, as superuser.
insert into os.projects (id, name) values ('00000000-0000-0000-0000-0000000000f1', 'Home');
insert into os.tasks (title, project_id) values ('Private task', '00000000-0000-0000-0000-0000000000f1');
insert into os.notes (title, body_md) values ('Private note', 'secret');

-- 1. Visitors (anon) can't even reach the schema.
select pg_temp.act('anon', '{}');
do $$ begin
  begin
    perform count(*) from os.tasks;
    raise exception 'anon must not read os.tasks';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from os.notes;
    raise exception 'anon must not read os.notes';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 2. Owner with password only (aal1): sees nothing, can't write.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.tasks) = 0, 'aal1 sees no tasks';
  assert (select count(*) from os.notes) = 0, 'aal1 sees no notes';
  assert (select count(*) from os.projects) = 0, 'aal1 sees no projects';
  begin
    insert into os.tasks (title) values ('sneaky');
    raise exception 'aal1 must not insert tasks';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 3. Another account, even with MFA: nothing.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.tasks) = 0, 'stranger sees no tasks';
  assert (select count(*) from os.notes) = 0, 'stranger sees no notes';
  update os.notes set body_md = 'defaced';
  delete from os.tasks;
end $$;
reset role;
do $$ begin
  assert (select body_md from os.notes where title = 'Private note') = 'secret', 'stranger could not change notes';
  assert (select count(*) from os.tasks) = 1, 'stranger could not delete tasks';
end $$;

-- 4. Owner with MFA: full access, and the rules on the data hold.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare t uuid;
begin
  assert (select count(*) from os.tasks) = 1, 'owner sees tasks';
  insert into os.tasks (title, priority, due_on, tags) values ('Write tests', 1, current_date, '{work}') returning id into t;
  assert (select completed_at from os.tasks where id = t) is null, 'new task is not completed';
  update os.tasks set status = 'done' where id = t;
  assert (select completed_at from os.tasks where id = t) is not null, 'done sets completed_at';
  update os.tasks set status = 'todo' where id = t;
  assert (select completed_at from os.tasks where id = t) is null, 'reopening clears completed_at';
  begin
    insert into os.tasks (title, priority) values ('bad', 7);
    raise exception 'priority 7 must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.tasks (title, due_time) values ('time without a day', '09:00');
    raise exception 'a due time needs a due day';
  exception when check_violation then null;
  end;
  insert into os.notes (title, journal_date) values ('Today', current_date);
  begin
    insert into os.notes (title, journal_date) values ('Today again', current_date);
    raise exception 'one journal entry per day';
  exception when unique_violation then null;
  end;
  -- Deleting a project keeps its tasks.
  delete from os.projects where id = '00000000-0000-0000-0000-0000000000f1';
  assert (select project_id from os.tasks where title = 'Private task') is null, 'tasks survive their project';
end $$;
reset role;

-- 5. The security report still finds nothing wrong.
do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
