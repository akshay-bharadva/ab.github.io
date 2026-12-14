-- Learning: owner-with-MFA only; schedule values are bounded; everything goes with its subject.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.subjects (id, name) values ('00000000-0000-0000-0000-0000000000e1', 'Private');
insert into os.topics (subject_id, title) values ('00000000-0000-0000-0000-0000000000e1', 'Private topic');

-- 1. Visitors can't reach any learning table.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['subjects', 'topics', 'reviews', 'study_sessions'] loop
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
  assert (select count(*) from os.topics) = 0, 'aal1 sees no topics';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.subjects) = 0, 'stranger sees no subjects';
  update os.topics set title = 'changed';
end $$;
reset role;
do $$ begin
  assert (select title from os.topics limit 1) = 'Private topic', 'stranger could not change topics';
end $$;

-- 3. The owner with MFA.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare s uuid; t uuid; r os.topics;
begin
  insert into os.subjects (name) values ('Spanish') returning id into s;
  insert into os.topics (subject_id, title) values (s, 'Subjunctive') returning id into t;
  select * into r from os.topics where id = t;
  assert r.due_on = current_date and r.ease = 2.50 and r.reps = 0, 'a new topic is due at once with default ease';

  update os.topics set due_on = current_date + 6, interval_days = 6, reps = 2 where id = t;
  insert into os.reviews (topic_id, grade, interval_days) values (t, 2, 6);
  insert into os.study_sessions (topic_id, minutes, note) values (t, 30, 'Worksheet');

  begin
    update os.topics set ease = 1.0 where id = t;
    raise exception 'ease below 1.3 must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.reviews (topic_id, grade, interval_days) values (t, 4, 1);
    raise exception 'grade 4 must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.study_sessions (topic_id, minutes) values (t, 0);
    raise exception 'a zero-minute session must be refused';
  exception when check_violation then null;
  end;

  delete from os.subjects where id = s;
  assert (select count(*) from os.topics where id = t) = 0, 'topics go with their subject';
  assert (select count(*) from os.reviews where topic_id = t) = 0, 'reviews go with their topic';
  assert (select count(*) from os.study_sessions where topic_id = t) = 0, 'sessions go with their topic';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
