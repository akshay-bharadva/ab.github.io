-- ════════════════════════════════════════════════════════════════════════
-- 0005 · PersonalOS: Tasks and Notes. Design: docs/ARCHITECTURE.md §11.
--
-- Everything lives in the `os` schema: no grants to anon at all, and every
-- table's only policy is app.is_owner() (the owner, MFA-verified). The
-- security report (app.security_report) fails if any of that slips.
--
-- Supabase setup: Settings → Data API → Exposed schemas must include `os`.
-- ════════════════════════════════════════════════════════════════════════

-- ── Tasks ───────────────────────────────────────────────────────────────
create table os.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  color text not null default 'gray' check (color in ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table os.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 300),
  notes_md text not null default '' check (char_length(notes_md) <= 20000),
  project_id uuid references os.projects (id) on delete set null,
  status text not null default 'todo' check (status in ('todo', 'doing', 'done', 'cancelled')),
  -- 1 is most urgent, 4 is "no priority".
  priority smallint not null default 4 check (priority between 1 and 4),
  -- A calendar day plus an optional time, read in the owner's own time zone.
  due_on date,
  due_time time,
  estimate_min int check (estimate_min > 0),
  tags text[] not null default '{}',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  check (due_time is null or due_on is not null)
);
create index tasks_open on os.tasks (status, due_on) where archived_at is null;
create index tasks_project on os.tasks (project_id);

-- completed_at follows status, so lists like "done this week" stay honest.
create or replace function os.task_completed_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;
create trigger tasks_completed before insert or update of status on os.tasks
  for each row execute function os.task_completed_at();

-- ── Notes ───────────────────────────────────────────────────────────────
create table os.notes (
  id uuid primary key default gen_random_uuid(),
  title text not null default '' check (char_length(title) <= 200),
  body_md text not null default '' check (char_length(body_md) <= 200000),
  folder text not null default '' check (char_length(folder) <= 80),
  tags text[] not null default '{}',
  pinned boolean not null default false,
  -- Set on daily journal entries: one per day.
  journal_date date unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index notes_recent on os.notes (updated_at desc) where archived_at is null;

-- ── Shared rules for every os table ────────────────────────────────────
create trigger projects_touch before update on os.projects for each row execute function app.touch_updated_at();
create trigger tasks_touch before update on os.tasks for each row execute function app.touch_updated_at();
create trigger notes_touch before update on os.notes for each row execute function app.touch_updated_at();

alter table os.projects enable row level security;
alter table os.tasks enable row level security;
alter table os.notes enable row level security;

create policy owner_all on os.projects for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.tasks for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.notes for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.projects, os.tasks, os.notes from public, anon;
grant select, insert, update, delete on os.projects, os.tasks, os.notes to authenticated;
revoke all on function os.task_completed_at() from public, anon, authenticated;

insert into app.schema_version (version, note) values (4, 'personal os: tasks and notes');
