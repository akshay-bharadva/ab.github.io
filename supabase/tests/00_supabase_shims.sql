-- Minimal stand-ins for the Supabase platform pieces the migrations use, so
-- they can run on plain Postgres in CI. Not shipped anywhere.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (id uuid primary key, email text);
grant usage on schema auth to anon, authenticated, service_role;

-- Same contract as Supabase: claims come from the request JWT.
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;
grant execute on function auth.jwt(), auth.uid() to anon, authenticated, service_role;

create schema extensions;

-- pg_net stand-in: records requests instead of sending them.
create schema net;
create table net.requests (id serial primary key, url text, headers jsonb, body jsonb, at timestamptz default now());
create function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}')
returns bigint language plpgsql as $$
declare rid bigint;
begin
  insert into net.requests (url, headers, body) values (url, headers, body) returning id into rid;
  return rid;
end $$;

-- Vault stand-in.
create schema vault;
create table vault.decrypted_secrets (name text primary key, decrypted_secret text);

grant usage on schema public to anon, authenticated, service_role;
