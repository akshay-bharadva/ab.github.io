-- Inventory: owner-with-MFA only; places nest without loops; values bounded; links behave.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.places (name) values ('Private room');
insert into os.items (name) values ('Private item');

-- 1. Visitors can't reach either table.
select pg_temp.act('anon', '{}');
do $$
declare t text;
begin
  foreach t in array array['places', 'items'] loop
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
  assert (select count(*) from os.items) = 0, 'aal1 sees no items';
  assert (select count(*) from os.places) = 0, 'aal1 sees no places';
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  update os.items set name = 'changed';
  delete from os.places;
end $$;
reset role;
do $$ begin
  assert (select name from os.items limit 1) = 'Private item', 'a stranger could not change items';
  assert (select count(*) from os.places) = 1, 'a stranger could not delete places';
end $$;

-- 3. The owner: nesting, bounds and links.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare room uuid; shelf uuid; box uuid; tin uuid; it uuid; p uuid; f uuid; t uuid;
begin
  insert into os.places (name) values ('Kitchen') returning id into room;
  insert into os.places (name, parent_id) values ('Cupboard', room) returning id into shelf;
  insert into os.places (name, parent_id) values ('Box', shelf) returning id into box;
  insert into os.places (name, parent_id) values ('Tin', box) returning id into tin;
  begin
    insert into os.places (name, parent_id) values ('Too deep', tin);
    raise exception 'a fifth level is refused';
  exception when check_violation then null;
  end;
  begin
    update os.places set parent_id = box where id = room;
    raise exception 'a place inside its own box is refused';
  exception when check_violation then null;
  end;
  begin
    update os.places set parent_id = room where id = room;
    raise exception 'a place inside itself is refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.items (name, quantity) values ('x', -1);
    raise exception 'negative quantities are refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.items (name, currency) values ('x', 'euro');
    raise exception 'currencies are three capital letters';
  exception when check_violation then null;
  end;
  begin
    insert into os.items (name, bought_on, warranty_until) values ('x', '2026-05-01', '2026-04-01');
    raise exception 'a warranty cannot end before the purchase';
  exception when check_violation then null;
  end;

  insert into os.people (name) values ('Sam') returning id into p;
  insert into os.files (name, status) values ('receipt.pdf', 'ready') returning id into f;
  insert into os.tasks (title) values ('Buy tea') returning id into t;
  insert into os.items (name, place_id, receipt_id, lent_to, lent_on, buy_task_id, min_quantity, quantity)
    values ('Tea', box, f, p, '2026-05-01', t, 2, 1) returning id into it;
  delete from os.files where id = f;
  delete from os.tasks where id = t;
  delete from os.people where id = p; -- works while the item is lent to them
  assert (select receipt_id is null and buy_task_id is null and lent_to is null from os.items where id = it), 'items outlive their receipt, task and borrower';
  delete from os.places where id = room;
  assert (select count(*) from os.places where id in (shelf, box, tin)) = 0, 'a place takes the places inside it';
  assert (select place_id is null from os.items where id = it), 'items in a deleted place stay, with no place';
end $$;
reset role;

do $$ begin
  assert (select count(*) from app.security_report()) = 0, format('security problems: %s', (select json_agg(r) from app.security_report() r));
end $$;
