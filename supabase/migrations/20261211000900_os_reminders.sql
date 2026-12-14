-- ════════════════════════════════════════════════════════════════════════
-- 0013 · PersonalOS: reminders (Web Push). Design: docs/ARCHITECTURE.md.
--
-- os.reminders: what to say and when (wall-clock time + weekdays in a time
-- zone, or a one-off moment). os.push_subscriptions: the devices that
-- turned notifications on. Both owner-with-MFA only, like every os table.
--
-- Sending: a pg_cron job (supabase/setup/reminders-cron.sql, run by hand
-- because it holds a secret) calls the send-reminders Edge Function every
-- minute. That function runs as service_role but gets no table access: only
-- the four functions below, which do exactly what sending needs.
-- ════════════════════════════════════════════════════════════════════════

create table os.reminders (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  body text not null default '' check (char_length(body) <= 300),
  -- Where tapping the notification goes: an admin page, never another site.
  url text not null default '/admin/' check (url ~ '^/admin/[A-Za-z0-9/_#?=&.-]*$' and url !~ '//'),
  time text not null default '09:00' check (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  days smallint[] not null default '{1,2,3,4,5,6,7}' check (days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  once_at timestamptz,
  tz text not null default 'UTC' check (char_length(tz) between 1 and 64),
  enabled boolean not null default true,
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reminders_when check (once_at is not null or cardinality(days) > 0)
);

create table os.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique check (endpoint ~ '^https://[^\s]+$' and char_length(endpoint) <= 2000),
  -- P-256 public key (65 bytes) and auth secret (16 bytes), base64url.
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{86,88}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22,24}$'),
  label text not null default '' check (char_length(label) <= 120),
  last_sent_at timestamptz,
  failures int not null default 0 check (failures >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A time zone Postgres doesn't know would make every reminder silently wrong: refuse it.
create function os.reminders_check_tz() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.tz) then
    raise exception 'unknown time zone: %', new.tz using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function os.reminders_check_tz() from public, anon, authenticated;

create trigger reminders_tz before insert or update of tz on os.reminders for each row execute function os.reminders_check_tz();
create trigger reminders_touch before update on os.reminders for each row execute function app.touch_updated_at();
create trigger push_subscriptions_touch before update on os.push_subscriptions for each row execute function app.touch_updated_at();

alter table os.reminders enable row level security;
alter table os.push_subscriptions enable row level security;
create policy owner_all on os.reminders for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.push_subscriptions for all to authenticated using (app.is_owner()) with check (app.is_owner());
revoke all on os.reminders, os.push_subscriptions from public, anon;
grant select, insert, update, delete on os.reminders, os.push_subscriptions to authenticated;

-- ── For the send-reminders Edge Function (service_role only) ──────────────

-- Enabled reminders; the function decides which are due (same code as the admin).
create function public.reminders_enabled()
returns setof os.reminders
language sql stable security definer set search_path = '' as $$
  select * from os.reminders where enabled
$$;

-- Marks a reminder sent, only if nobody sent it since `seen` (two overlapping
-- runs can't both send it). True when this caller won.
create function public.reminders_claim(p_id uuid, p_seen timestamptz)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update os.reminders set last_sent_at = now()
   where id = p_id and enabled and last_sent_at is not distinct from p_seen;
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- Devices to send to: only what encryption needs.
create function public.push_targets()
returns table (id uuid, endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select id, endpoint, p256dh, auth from os.push_subscriptions
$$;

-- Records a send. A subscription the push service says is gone (404/410), or
-- one that failed 10 times in a row, is removed.
create function public.push_result(p_id uuid, p_ok boolean, p_gone boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_gone then
    delete from os.push_subscriptions where id = p_id;
  elsif p_ok then
    update os.push_subscriptions set last_sent_at = now(), failures = 0 where id = p_id;
  else
    update os.push_subscriptions set failures = failures + 1 where id = p_id;
    delete from os.push_subscriptions where id = p_id and failures >= 10;
  end if;
end $$;

revoke all on function public.reminders_enabled(), public.reminders_claim(uuid, timestamptz), public.push_targets(), public.push_result(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.reminders_enabled(), public.reminders_claim(uuid, timestamptz), public.push_targets(), public.push_result(uuid, boolean, boolean) to service_role;

insert into app.schema_version (version, note) values (12, 'personal os: reminders');
