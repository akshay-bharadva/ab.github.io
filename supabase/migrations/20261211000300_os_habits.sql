-- ════════════════════════════════════════════════════════════════════════
-- 0007 · PersonalOS: Habits. Design: docs/ARCHITECTURE.md §11.4.
--
-- A habit is either daily ("meditate", "8 glasses of water") or N times a
-- week ("gym 3× a week"). Each day you did it gets one log row; `value`
-- counts toward `target` (1 for a simple yes/no habit). Same isolation as
-- every os table: no anon grants, owner-with-MFA policies only.
-- ════════════════════════════════════════════════════════════════════════

create table os.habits (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  color text not null default 'green' check (color in ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink')),
  cadence text not null default 'daily' check (cadence in ('daily', 'weekly')),
  -- Weekly habits: how many days a week count as a success.
  times_per_week smallint not null default 3 check (times_per_week between 1 and 7),
  -- How much makes a day "done" (1 for yes/no), and what it's counted in.
  target int not null default 1 check (target between 1 and 1000),
  unit text not null default '' check (char_length(unit) <= 20),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table os.habit_logs (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references os.habits (id) on delete cascade,
  day date not null,
  value int not null default 1 check (value between 1 and 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (habit_id, day)
);
create index habit_logs_day on os.habit_logs (day);

create trigger habits_touch before update on os.habits for each row execute function app.touch_updated_at();
create trigger habit_logs_touch before update on os.habit_logs for each row execute function app.touch_updated_at();

alter table os.habits enable row level security;
alter table os.habit_logs enable row level security;
create policy owner_all on os.habits for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.habit_logs for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.habits, os.habit_logs from public, anon;
grant select, insert, update, delete on os.habits, os.habit_logs to authenticated;

insert into app.schema_version (version, note) values (6, 'personal os: habits');
