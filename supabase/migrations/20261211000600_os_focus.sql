-- ════════════════════════════════════════════════════════════════════════
-- 0010 · PersonalOS: Focus. Design: docs/ARCHITECTURE.md §11.4.
--
-- A focus session is a timed block of work, optionally on a task. The start
-- time lives in the database, so a running timer survives reloads and shows
-- on any device. At most one session runs at a time (ended_at is null).
-- Same isolation as every os table: no anon grants, owner-with-MFA only.
-- ════════════════════════════════════════════════════════════════════════

create table os.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references os.tasks (id) on delete set null,
  kind text not null default 'pomodoro' check (kind in ('pomodoro', 'deep')),
  planned_min smallint not null check (planned_min between 1 and 240),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint focus_times check (ended_at is null or (ended_at > started_at and ended_at <= started_at + interval '24 hours'))
);
create unique index focus_one_running on os.focus_sessions ((true)) where ended_at is null;
create index focus_started on os.focus_sessions (started_at);

create trigger focus_sessions_touch before update on os.focus_sessions for each row execute function app.touch_updated_at();

alter table os.focus_sessions enable row level security;
create policy owner_all on os.focus_sessions for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.focus_sessions from public, anon;
grant select, insert, update, delete on os.focus_sessions to authenticated;

insert into app.schema_version (version, note) values (9, 'personal os: focus');
