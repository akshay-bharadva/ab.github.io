-- Life wheel: owner-with-MFA only; scores 1–10; one rating per area per day.

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

insert into os.life_ratings (id, day, area, score) values ('00000000-0000-0000-0000-0000000000a1', '2026-12-01', 'Health', 6);

-- 1. Visitors can't reach it.
select pg_temp.act('anon', '{}');
do $$ begin
  begin
    perform count(*) from os.life_ratings;
    raise exception 'anon must not read os.life_ratings';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 2. Password-only owner and another account see and change nothing.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.life_ratings) = 0, 'aal1 sees no ratings';
  begin
    insert into os.life_ratings (area, score) values ('Money', 5);
    raise exception 'aal1 must not add ratings';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.life_ratings) = 0, 'stranger sees no ratings';
  update os.life_ratings set score = 1;
  delete from os.life_ratings;
end $$;
reset role;
do $$ begin
  assert (select score from os.life_ratings) = 6, 'stranger could not change it';
end $$;

-- 3. The owner with MFA: rates, re-rates the same day, and bad scores are refused.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$ begin
  insert into os.life_ratings (day, area, score) values ('2026-12-27', 'Health', 7), ('2026-12-27', 'Money', 4);
  insert into os.life_ratings (day, area, score) values ('2026-12-27', 'Money', 5)
    on conflict (day, area) do update set score = excluded.score;
  assert (select score from os.life_ratings where day = '2026-12-27' and area = 'Money') = 5, 'a same-day rating replaces the old one';
  assert (select count(*) from os.life_ratings) = 3, 'one row per area per day';
  begin
    insert into os.life_ratings (area, score) values ('Fun', 11);
    raise exception 'a score above 10 must be refused';
  exception when check_violation then null;
  end;
  begin
    insert into os.life_ratings (area, score) values ('', 5);
    raise exception 'an empty area must be refused';
  exception when check_violation then null;
  end;
end $$;
reset role;
