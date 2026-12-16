-- Tasks core: owner-with-MFA only; one level of subtasks; sections stay in
-- their project; dependencies never loop; saved views are checked.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.projects (id, name) values ('00000000-0000-0000-0000-0000000000f1', 'Home');
insert into os.task_sections (id, project_id, name) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f1', 'Backlog');
insert into os.task_views (id, name) values ('00000000-0000-0000-0000-0000000000f3', 'Mine');

-- 1. Visitors can't reach any of it.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['task_sections', 'task_deps', 'task_views'] loop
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
  assert (select count(*) from os.task_sections) = 0, 'aal1 sees no sections';
  assert (select count(*) from os.task_views) = 0, 'aal1 sees no views';
  begin
    insert into os.task_views (name) values ('x');
    raise exception 'aal1 must not add views';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.task_sections) = 0, 'stranger sees no sections';
  update os.task_sections set name = 'x';
  delete from os.task_views;
end $$;
reset role;
do $$ begin
  assert (select name from os.task_sections) = 'Backlog', 'stranger could not rename it';
  assert (select count(*) from os.task_views) = 1, 'stranger could not delete views';
end $$;

-- 3. The owner with MFA.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare p uuid; q uuid; s uuid; a uuid; b uuid; c uuid; sub uuid;
begin
  insert into os.projects (name) values ('Trip') returning id into p;
  insert into os.projects (name) values ('Work') returning id into q;
  insert into os.task_sections (project_id, name) values (p, 'Booking') returning id into s;
  insert into os.tasks (title, project_id, section_id) values ('Book flights', p, s) returning id into a;
  insert into os.tasks (title, project_id) values ('Pack', p) returning id into b;
  insert into os.tasks (title) values ('Passport') returning id into c;

  -- New tasks sort after older ones.
  assert (select sort_key from os.tasks where id = b) >= (select sort_key from os.tasks where id = a), 'new tasks go last';

  -- Sections stay in their project.
  update os.tasks set project_id = q where id = a;
  assert (select section_id from os.tasks where id = a) is null, 'moving project drops a section from the old one';
  update os.tasks set project_id = p, section_id = s where id = a;
  assert (select section_id from os.tasks where id = a) = s, 'a section of its own project is kept';
  delete from os.task_sections where id = s;
  assert (select count(*) from os.tasks where id = a) = 1, 'deleting a section keeps its tasks';

  -- Subtasks: one level, deleted with their parent.
  insert into os.tasks (title, parent_id) values ('Window seat', a) returning id into sub;
  begin
    insert into os.tasks (title, parent_id) values ('Too deep', sub);
    raise exception 'subtasks must go one level deep';
  exception when check_violation then null;
  end;
  begin
    update os.tasks set parent_id = b where id = a;
    raise exception 'a task with subtasks must not become one';
  exception when check_violation then null;
  end;
  begin
    update os.tasks set parent_id = c where id = c;
    raise exception 'a task must not be its own parent';
  exception when check_violation then null;
  end;

  -- Dates.
  begin
    update os.tasks set start_on = '2026-12-20', due_on = '2026-12-10' where id = b;
    raise exception 'start must not be after due';
  exception when check_violation then null;
  end;
  update os.tasks set start_on = '2026-12-10', due_on = '2026-12-20' where id = b;

  -- Dependencies: no self, no loops; gone with either task.
  insert into os.task_deps (task_id, blocked_by) values (b, a);
  insert into os.task_deps (task_id, blocked_by) values (c, b);
  begin
    insert into os.task_deps (task_id, blocked_by) values (a, c);
    raise exception 'a loop of three must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.task_deps (task_id, blocked_by) values (a, b);
    raise exception 'a loop of two must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.task_deps (task_id, blocked_by) values (a, a);
    raise exception 'a task must not block itself';
  exception when check_violation then null;
  end;

  delete from os.tasks where id = a;
  assert (select count(*) from os.tasks where id = sub) = 0, 'subtasks go with their parent';
  assert (select count(*) from os.task_deps where blocked_by = a) = 0, 'dependencies go with the task';
  assert (select count(*) from os.task_deps where task_id = c) = 1, 'other dependencies stay';

  -- Saved views.
  begin
    insert into os.task_views (name, layout) values ('Gantt', 'gantt');
    raise exception 'layout must be list, table, board or timeline';
  exception when check_violation then null;
  end;
  begin
    insert into os.task_views (name, group_by) values ('By mood', 'mood');
    raise exception 'group_by must be a known field';
  exception when check_violation then null;
  end;
  insert into os.task_views (name, layout, query, group_by, sort_by, project_id) values ('Trip board', 'board', 'is:open', 'section', 'manual', p);
  delete from os.projects where id = p;
  assert (select count(*) from os.task_views where name = 'Trip board') = 0, 'a project view goes with its project';
  assert (select count(*) from os.task_sections where project_id = p) = 0, 'sections go with their project';
end $$;
reset role;

do $$ begin
  assert (select max(version) from app.schema_version) >= 24, 'schema version recorded';
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
