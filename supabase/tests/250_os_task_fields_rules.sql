-- Task fields and rules: owner-with-MFA only; names fit filters; rules need an action.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.task_fields (id, name, kind, options) values ('00000000-0000-0000-0000-0000000000f1', 'Stage', 'select', '["Idea","Done"]');
insert into os.task_rules (name, trigger, actions) values ('Urgent today', 'created', '[{"type":"set_due","value":"today"}]');

-- 1. Visitors can't reach them.
select pg_temp.act('anon', '{}');
do $$ begin
  begin
    perform count(*) from os.task_fields;
    raise exception 'anon must not read os.task_fields';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from os.task_rules;
    raise exception 'anon must not read os.task_rules';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 2. Password-only owner and another account see nothing.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.task_fields) = 0, 'aal1 sees no fields';
  assert (select count(*) from os.task_rules) = 0, 'aal1 sees no rules';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.task_fields) = 0, 'stranger sees no fields';
  delete from os.task_rules;
end $$;
reset role;
do $$ begin
  assert (select count(*) from os.task_rules) = 1, 'stranger could not delete rules';
end $$;

-- 3. The owner with MFA: values on tasks, grouping by a field, and the checks.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$ begin
  insert into os.tasks (title, fields) values ('With a stage', '{"00000000-0000-0000-0000-0000000000f1":"Idea"}');
  assert (select fields->>'00000000-0000-0000-0000-0000000000f1' from os.tasks where title = 'With a stage') = 'Idea', 'a task keeps its field values';
  insert into os.task_views (name, group_by) values ('By stage', 'field:00000000-0000-0000-0000-0000000000f1');
  begin
    insert into os.task_fields (name, kind) values ('stage', 'text');
    raise exception 'field names must be unique whatever the case';
  exception when unique_violation then null;
  end;
  begin
    insert into os.task_fields (name, kind) values ('Two words', 'text');
    raise exception 'a field name with a space must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.tasks (title, fields) values ('Bad', '[]');
    raise exception 'fields must be an object';
  exception when check_violation then null;
  end;
  begin
    insert into os.task_rules (name, trigger, actions) values ('Empty', 'completed', '[]');
    raise exception 'a rule needs an action';
  exception when check_violation then null;
  end;
  begin
    insert into os.task_views (name, group_by) values ('Bad', 'field:nope');
    raise exception 'grouping by a malformed field must be refused';
  exception when check_violation then null;
  end;
end $$;
reset role;
