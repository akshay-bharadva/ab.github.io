-- Admin functions: who can call what. Runs after 10_security.sql (same database,
-- so the owner/stranger users already exist).

create function pg_temp.act(r text, claims jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, false);
  execute format('set role %I', r);
end $$;

-- 1. Visitors can call neither function.
select pg_temp.act('anon', '{}');
do $$ begin
  begin
    perform public.admin_status();
    raise exception 'anon must not call admin_status';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_overview();
    raise exception 'anon must not call admin_overview';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 2. Owner after password only (aal1): told to finish MFA, no data.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}');
do $$
declare s jsonb := public.admin_status();
begin
  assert (s ->> 'owner_account')::boolean, 'aal1 owner: owner_account';
  assert not (s ->> 'is_owner')::boolean, 'aal1 owner: not yet is_owner';
  assert s ->> 'aal' = 'aal1', 'aal1 reported';
  begin
    perform public.admin_overview();
    raise exception 'aal1 must not get the overview';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 3. Another account, even with MFA: not the owner, no data.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}');
do $$
declare s jsonb := public.admin_status();
begin
  assert not (s ->> 'owner_account')::boolean, 'stranger is not owner_account';
  assert not (s ->> 'is_owner')::boolean, 'stranger is not owner';
  begin
    perform public.admin_overview();
    raise exception 'stranger must not get the overview';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 4. Owner with MFA: full overview, and the security report is clean.
select pg_temp.act('authenticated', '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}');
do $$
declare o jsonb := public.admin_overview();
begin
  assert (public.admin_status() ->> 'is_owner')::boolean, 'aal2 owner is_owner';
  assert (o -> 'posts' ->> 'draft')::int >= 1, 'overview counts drafts too';
  assert (o ->> 'schema_version')::int >= 2, 'schema version 2 or later';
  assert jsonb_array_length(o -> 'security_problems') = 0, format('security problems: %s', o -> 'security_problems');
  assert o ? 'messages_new' and o ? 'last_heartbeat' and o ? 'last_backup', 'overview keys';
  begin
    perform count(*) from app.backups;
    raise exception 'the backup log is not readable through the API roles';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
