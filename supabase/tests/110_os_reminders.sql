-- Reminders: owner-with-MFA only; safe values only; the sender's functions are service_role only.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.reminders (id, title, time, tz) values ('00000000-0000-0000-0000-0000000000f1', 'Private', '08:00', 'Europe/London');
insert into os.push_subscriptions (id, endpoint, p256dh, auth)
values ('00000000-0000-0000-0000-0000000000f2', 'https://push.example.com/a', repeat('A', 87), repeat('B', 22));

-- 1. Visitors and other accounts see nothing; nobody but service_role runs the sender's functions.
select pg_temp.act('anon', '{}');
do $$ begin
  begin
    perform count(*) from os.reminders;
    raise exception 'anon must not read reminders';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.push_targets();
    raise exception 'anon must not list push targets';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.reminders) = 0, 'a stranger sees no reminders';
  assert (select count(*) from os.push_subscriptions) = 0, 'a stranger sees no devices';
end $$;
reset role;

select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$ begin
  -- Even the owner can't call the sender's functions directly: they bypass RLS.
  begin
    perform public.reminders_claim('00000000-0000-0000-0000-0000000000f1', null);
    raise exception 'authenticated must not claim reminders';
  exception when insufficient_privilege then null;
  end;

  assert (select count(*) from os.reminders) = 1, 'the owner sees reminders';

  -- 2. Values that could be abused or would silently break are refused.
  begin
    insert into os.reminders (title, url) values ('x', 'https://evil.example/');
    raise exception 'a link off the admin must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.reminders (title, url) values ('x', '/admin//evil.example');
    raise exception 'a protocol-relative link must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.reminders (title, time) values ('x', '25:00');
    raise exception 'a bad time must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.reminders (title, tz) values ('x', 'Mars/Olympus');
    raise exception 'an unknown time zone must be refused';
  exception when invalid_parameter_value then null;
  end;
  begin
    insert into os.reminders (title, days) values ('x', '{}');
    raise exception 'a repeating reminder with no days must be refused';
  exception when check_violation then null;
  end;
  insert into os.reminders (title, days, once_at, tz) values ('One-off', '{}', now() + interval '1 hour', 'Asia/Kolkata');
  begin
    insert into os.push_subscriptions (endpoint, p256dh, auth) values ('http://push.example.com/b', repeat('A', 87), repeat('B', 22));
    raise exception 'a non-https push endpoint must be refused';
  exception when check_violation then null;
  end;
end $$;
reset role;

-- 3. The sender (service_role): claim once, then record results.
set role service_role;
do $$
declare seen timestamptz;
begin
  assert (select count(*) from public.reminders_enabled()) = 2, 'enabled reminders are listed';
  assert public.reminders_claim('00000000-0000-0000-0000-0000000000f1', null), 'the first claim wins';
  assert not public.reminders_claim('00000000-0000-0000-0000-0000000000f1', null), 'a second claim with the old value loses';
  assert (select count(*) from public.push_targets()) = 1, 'devices are listed';

  perform public.push_result('00000000-0000-0000-0000-0000000000f2', false, false);
  perform public.push_result('00000000-0000-0000-0000-0000000000f2', true, false);
  perform public.push_result('00000000-0000-0000-0000-0000000000f2', false, true);
  assert (select count(*) from public.push_targets()) = 0, 'a gone subscription is removed';

  -- service_role still has no direct table access.
  begin
    perform count(*) from os.reminders;
    raise exception 'service_role must not read os tables directly';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$ begin
  assert (select failures from os.push_subscriptions limit 1) is null, 'nothing left behind';
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
