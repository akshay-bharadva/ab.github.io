-- Security and behaviour tests. Each block raises on failure; the runner
-- stops at the first error (ON_ERROR_STOP).

-- Helpers to act as a role with given JWT claims.
create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

-- Fixtures (as superuser)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'stranger@example.com');
insert into app.owner (id) values ('00000000-0000-0000-0000-00000000000a');

insert into public.projects (slug, status, published_at, title, summary, kind, role, start_month)
values ('live', 'published', now() - interval '1 day', 'Live', 's', 'project', 'r', '2024-01'),
       ('draft', 'draft', null, 'Draft', 's', 'project', 'r', '2024-01'),
       ('future', 'published', now() + interval '7 days', 'Future', 's', 'project', 'r', '2024-01');
insert into public.posts (slug, status, published_at, title, excerpt)
values ('hello', 'published', now() - interval '1 day', 'Hello', 'x'),
       ('secret', 'draft', null, 'Secret', 'x');
insert into public.site_documents (key, data) values ('site', '{"name":"Test"}');

-- 1. Visitors see only published, already-live content.
select pg_temp.act('anon', '{}');
do $$ begin
  assert (select array_agg(slug order by slug) from public.projects) = array['live'], 'anon must see only live projects';
  assert (select array_agg(slug) from public.posts) = array['hello'], 'anon must see only published posts';
  assert (select count(*) from public.site_documents) = 1, 'anon reads documents';
end $$;

-- 2. Visitors cannot write content.
do $$ begin
  begin
    insert into public.posts (slug, title, excerpt) values ('x', 'x', 'x');
    raise exception 'anon insert should have failed';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 3. Visitors cannot read messages or call the secret-only keep-alive.
do $$ begin
  begin
    perform count(*) from public.messages;
    raise exception 'anon read messages';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.keepalive('anon');
    raise exception 'anon called keepalive';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4. The contact form works, validates, and rate-limits.
do $$ begin
  assert public.submit_message('Ada', 'Ada@Example.com', 'job', 'Hello, this is a long enough message.'), 'submit ok';
  -- honeypot: pretends success, stores nothing
  assert public.submit_message('Bot', 'bot@example.com', 'job', 'Buy cheap things now, very good offer', 'http://spam'), 'honeypot ok';
  begin
    perform public.submit_message('Ada', 'ada@example.com', 'job', 'too short');
    raise exception 'short message accepted';
  exception when check_violation then null;
  end;
  perform public.submit_message('Ada', 'ada@example.com', 'job', 'Second message, long enough to pass.');
  perform public.submit_message('Ada', 'ada@example.com', 'job', 'Third message, long enough to pass..');
  begin
    perform public.submit_message('Ada', 'ada@example.com', 'job', 'Fourth message within the hour, blocked.');
    raise exception 'rate limit not enforced';
  exception when raise_exception then null;
  end;
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.messages) = 3, 'exactly three real messages stored';
  assert not exists (select 1 from public.messages where email = 'bot@example.com'), 'honeypot stored nothing';
end $$;

-- 5. The owner WITHOUT MFA (aal1) is treated like a stranger.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert not app.is_owner(), 'aal1 must not count as owner';
  assert (select count(*) from public.messages) = 0, 'aal1 cannot read messages';
  assert (select count(*) from public.projects) = 1, 'aal1 sees only public projects';
  begin
    insert into public.posts (slug, title, excerpt) values ('nope', 't', 'x');
    raise exception 'aal1 insert should fail';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 6. Another signed-in user, even with MFA, is not the owner.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$ begin
  assert not app.is_owner(), 'stranger must not be owner';
  assert (select count(*) from public.messages) = 0, 'stranger cannot read messages';
end $$;

-- 7. The owner WITH MFA can do everything.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$ begin
  assert app.is_owner(), 'owner with aal2';
  assert (select count(*) from public.projects) = 3, 'owner sees drafts and scheduled';
  assert (select count(*) from public.messages) = 3, 'owner reads messages';
  insert into public.posts (slug, title, excerpt) values ('new-draft', 'New', 'x');
  update public.posts set status = 'published', published_at = now() where slug = 'new-draft';
end $$;
reset role;

-- 8. A published row without a publish date is rejected.
do $$ begin
  begin
    insert into public.posts (slug, status, title, excerpt) values ('bad', 'published', 't', 'x');
    raise exception 'published without date accepted';
  exception when check_violation then null;
  end;
end $$;

-- 9. Health check is public and accurate; keep-alive writes with the secret role.
select pg_temp.act('anon', '{}');
do $$
declare h json;
begin
  h := public.site_health();
  assert (h ->> 'schema_version')::int >= 1, 'schema version';
  assert (h -> 'modules' ->> 'posts')::boolean, 'posts module live';
end $$;
reset role;
select pg_temp.act('service_role', '{}');
do $$ begin
  assert public.keepalive('test') is not null, 'keepalive returns a timestamp';
end $$;
reset role;
do $$ begin
  assert (select count(*) from app.heartbeat where source = 'test') = 1, 'heartbeat row written';
end $$;

-- 10. PersonalOS defaults: a new os table is invisible to anon even before policies exist.
create table os.tasks_probe (id int primary key, title text);
alter table os.tasks_probe enable row level security;
create policy owner_all on os.tasks_probe for all to authenticated using (app.is_owner()) with check (app.is_owner());
insert into os.tasks_probe values (1, 'private');
select pg_temp.act('anon', '{}');
do $$ begin
  begin
    perform count(*) from os.tasks_probe;
    raise exception 'anon reached an os table';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$ begin
  assert (select count(*) from os.tasks_probe) = 0, 'aal1 owner sees no os rows';
end $$;
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$ begin
  assert (select count(*) from os.tasks_probe) = 1, 'aal2 owner sees os rows';
end $$;
reset role;

-- 11. The security report is empty for a correct setup and catches a broken one.
do $$ begin
  assert not exists (select 1 from app.security_report()), 'security report should be clean';
end $$;
create table os.leaky (id int);
grant select on os.leaky to anon;
do $$ begin
  assert (select count(*) from app.security_report() where object = 'os.leaky') = 2, 'report flags missing RLS and anon grant';
end $$;
drop table os.leaky;
drop table os.tasks_probe;

-- 12. Rebuild trigger: silent until configured, then one request per statement.
delete from net.requests;
update public.posts set title = 'Hello again' where slug = 'hello';
do $$ begin
  assert (select count(*) from net.requests) = 0, 'no request while disabled';
end $$;
insert into vault.decrypted_secrets values ('gh_dispatch_token', 'test-token');
update app.rebuild_config set repo = 'owner/repo', enabled = true, last_requested_at = null;
update public.posts set title = 'Hello once more' where slug in ('hello', 'new-draft');
do $$
declare r net.requests;
begin
  select * into r from net.requests;
  assert (select count(*) from net.requests) = 1, 'one request for a multi-row update';
  assert r.url = 'https://api.github.com/repos/owner/repo/dispatches', 'dispatch url';
  assert r.headers ->> 'Authorization' = 'Bearer test-token', 'token from vault';
  assert r.body ->> 'event_type' = 'content-published', 'event type';
end $$;
update public.posts set title = 'Debounced' where slug = 'hello';
do $$ begin
  assert (select count(*) from net.requests) = 1, 'second write within 30s is debounced';
end $$;

select 'ALL SQL TESTS PASSED' as result;
