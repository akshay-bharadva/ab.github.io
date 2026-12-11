-- Money: owner-with-MFA only; exact amounts; transfers stay paired; deletes cascade.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.accounts (id, name, currency, opening_balance) values ('00000000-0000-0000-0000-0000000000d1', 'Private', 'EUR', 1000);
insert into os.transactions (account_id, date, amount, payee) values ('00000000-0000-0000-0000-0000000000d1', current_date, -42.50, 'Shop');

-- 1. Visitors can't reach any money table.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['accounts', 'categories', 'transactions', 'budgets'] loop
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
  assert (select count(*) from os.accounts) = 0, 'aal1 sees no accounts';
  assert (select count(*) from os.transactions) = 0, 'aal1 sees no transactions';
  begin
    insert into os.transactions (account_id, date, amount) values ('00000000-0000-0000-0000-0000000000d1', current_date, 1);
    raise exception 'aal1 must not add transactions';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.accounts) = 0, 'stranger sees no accounts';
  update os.transactions set amount = 1000000;
  delete from os.accounts;
end $$;
reset role;
do $$ begin
  assert (select amount from os.transactions limit 1) = -42.50, 'stranger could not change amounts';
  assert (select count(*) from os.accounts) = 1, 'stranger could not delete accounts';
end $$;

-- 3. The owner with MFA.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare a uuid; b uuid; c uuid; t uuid := gen_random_uuid();
begin
  insert into os.accounts (name, currency, opening_balance) values ('Checking', 'EUR', 100.10) returning id into a;
  insert into os.accounts (name, type, currency) values ('Savings', 'savings', 'EUR') returning id into b;
  insert into os.categories (name) values ('Groceries') returning id into c;

  -- numeric, not float: 0.1 + 0.2 is exactly 0.3.
  insert into os.transactions (account_id, date, amount, category_id) values (a, '2026-12-01', 0.1, c), (a, '2026-12-02', 0.2, c);
  assert (select sum(amount) from os.transactions where account_id = a) = 0.3, 'exact sums';

  -- A transfer: both sides in one statement.
  insert into os.transactions (account_id, date, amount, transfer_id) values (a, '2026-12-03', -50, t), (b, '2026-12-03', 50, t);
  delete from os.transactions where account_id = b and transfer_id = t;
  assert (select count(*) from os.transactions where transfer_id = t) = 0, 'deleting one side deletes the other';

  begin
    insert into os.transactions (account_id, date, amount, category_id, transfer_id) values (a, current_date, -1, c, gen_random_uuid());
    raise exception 'a transfer must not have a category';
  exception when check_violation then null;
  end;
  begin
    insert into os.transactions (account_id, date, amount) values (a, current_date, 0);
    raise exception 'a zero amount must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.accounts (name, currency) values ('Bad', 'euro');
    raise exception 'currency must be a 3-letter code';
  exception when check_violation then null;
  end;
  insert into os.budgets (category_id, month, amount) values (c, '2026-12-01', 300);
  begin
    insert into os.budgets (category_id, month, amount) values (c, '2026-12-15', 300);
    raise exception 'budgets are per calendar month';
  exception when check_violation then null;
  end;
  begin
    insert into os.budgets (category_id, month, amount) values (c, '2026-12-01', 400);
    raise exception 'one budget per category per month';
  exception when unique_violation then null;
  end;

  delete from os.categories where id = c;
  assert (select count(*) from os.transactions where account_id = a and category_id is null) = 2, 'transactions keep their amounts when a category goes';
  assert (select count(*) from os.budgets where category_id = c) = 0, 'budgets go with their category';
  delete from os.accounts where id = a;
  assert (select count(*) from os.transactions where account_id = a) = 0, 'transactions go with their account';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
