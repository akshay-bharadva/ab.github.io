-- Money, recurring: owner-with-MFA only; sane dates; links survive deletes.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.accounts (id, name, currency) values ('00000000-0000-0000-0000-0000000000e1', 'Bills', 'EUR');
insert into os.recurring (id, account_id, amount, payee, start_on, next_on) values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e1', -950, 'Rent', '2026-01-01', '2026-12-01');

-- 1. Visitors can't reach it.
select pg_temp.act('anon', '{}');
do $$ begin
  begin
    perform count(*) from os.recurring;
    raise exception 'anon must not read os.recurring';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 2. Password-only owner and another account see and change nothing.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.recurring) = 0, 'aal1 sees no recurring';
  begin
    insert into os.recurring (account_id, amount, payee, start_on, next_on) values ('00000000-0000-0000-0000-0000000000e1', 1, 'x', current_date, current_date);
    raise exception 'aal1 must not add recurring';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.recurring) = 0, 'stranger sees no recurring';
  update os.recurring set amount = 1;
  delete from os.recurring;
end $$;
reset role;
do $$ begin
  assert (select amount from os.recurring) = -950, 'stranger could not change it';
end $$;

-- 3. The owner with MFA.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare a uuid; r uuid;
begin
  insert into os.accounts (name, currency) values ('Checking', 'EUR') returning id into a;
  insert into os.recurring (account_id, amount, payee, cadence, every, start_on, next_on) values (a, 3000, 'Salary', 'monthly', 1, '2026-01-25', '2026-12-25') returning id into r;
  insert into os.transactions (account_id, date, amount, payee, recurring_id) values (a, '2026-11-25', 3000, 'Salary', r);
  begin
    insert into os.recurring (account_id, amount, payee, start_on, next_on) values (a, -10, 'Gym', '2026-12-01', '2026-11-01');
    raise exception 'next_on must not be before start_on';
  exception when check_violation then null;
  end;
  begin
    insert into os.recurring (account_id, amount, payee, start_on, next_on, every) values (a, -10, 'Gym', '2026-12-01', '2026-12-01', 0);
    raise exception 'every must be at least 1';
  exception when check_violation then null;
  end;
  begin
    insert into os.recurring (account_id, amount, payee, start_on, next_on, cadence) values (a, -10, 'Gym', '2026-12-01', '2026-12-01', 'daily');
    raise exception 'cadence is weekly, monthly or yearly';
  exception when check_violation then null;
  end;
  begin
    insert into os.recurring (account_id, amount, payee, start_on, next_on) values (a, 0, 'Gym', '2026-12-01', '2026-12-01');
    raise exception 'a zero amount must be refused';
  exception when check_violation then null;
  end;

  delete from os.recurring where id = r;
  assert (select count(*) from os.transactions where account_id = a and recurring_id is null) = 1, 'transactions stay when their rule goes';
  delete from os.accounts where id = a;
  assert (select count(*) from os.recurring where account_id = a) = 0, 'rules go with their account';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
