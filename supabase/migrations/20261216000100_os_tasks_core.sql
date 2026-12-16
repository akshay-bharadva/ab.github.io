-- ════════════════════════════════════════════════════════════════════════
-- 0024 · PersonalOS: Tasks, the core of a work tracker. Design:
-- docs/ARCHITECTURE.md §11.
--
-- What Asana, monday.com and GitHub Projects share, for one person:
--   · sections: stages inside a project (Asana sections, monday groups)
--   · subtasks: one level, deleted with their parent
--   · a manual order (sort_key, fractional so a move writes one row)
--   · a start date, for the timeline
--   · "blocked by" between tasks, never in a loop
--   · saved views: a layout with its filter, grouping and sort
-- Same isolation as every os table: no anon grants, owner-with-MFA only.
-- ════════════════════════════════════════════════════════════════════════

create table os.task_sections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references os.projects (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  sort_key double precision not null default extract(epoch from clock_timestamp()),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index task_sections_project on os.task_sections (project_id, sort_key);

alter table os.tasks
  add column section_id uuid references os.task_sections (id) on delete set null,
  add column parent_id uuid references os.tasks (id) on delete cascade,
  add column sort_key double precision not null default extract(epoch from clock_timestamp()),
  add column start_on date,
  add constraint task_not_own_parent check (parent_id is null or parent_id <> id),
  add constraint task_start_before_due check (start_on is null or due_on is null or start_on <= due_on);
-- Existing tasks keep the order they were added in.
update os.tasks set sort_key = extract(epoch from created_at);
create index tasks_parent on os.tasks (parent_id) where parent_id is not null;
create index tasks_section on os.tasks (section_id) where section_id is not null;

-- Subtasks go one level deep: a subtask's parent is a top-level task, and a
-- task with subtasks can't become one. A section belongs to the task's own
-- project; one from another project (say, after moving the task) is dropped.
create function os.tasks_check_tree() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.parent_id is not null then
    if exists (select 1 from os.tasks where id = new.parent_id and parent_id is not null) then
      raise exception 'subtasks go one level deep' using errcode = 'check_violation';
    end if;
    if exists (select 1 from os.tasks where parent_id = new.id) then
      raise exception 'a task with subtasks cannot become a subtask' using errcode = 'check_violation';
    end if;
  end if;
  if new.section_id is not null and not exists (
    select 1 from os.task_sections s where s.id = new.section_id and s.project_id is not distinct from new.project_id
  ) then
    new.section_id := null;
  end if;
  return new;
end $$;
create trigger tasks_tree before insert or update of parent_id, section_id, project_id on os.tasks
  for each row execute function os.tasks_check_tree();

create table os.task_deps (
  task_id uuid not null references os.tasks (id) on delete cascade,
  blocked_by uuid not null references os.tasks (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (task_id, blocked_by),
  check (task_id <> blocked_by)
);
create index task_deps_blocked_by on os.task_deps (blocked_by);

-- No loops: A blocked by B blocked by … A.
create function os.task_deps_check() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (
    with recursive chain(id) as (
      select d.blocked_by from os.task_deps d where d.task_id = new.blocked_by
      union
      select d.blocked_by from os.task_deps d join chain c on d.task_id = c.id
    )
    select 1 from chain where id = new.task_id
  ) then
    raise exception 'that would make tasks block each other in a loop' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger task_deps_loop before insert or update on os.task_deps for each row execute function os.task_deps_check();

create table os.task_views (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  layout text not null default 'list' check (layout in ('list', 'table', 'board', 'timeline')),
  -- The filter as typed, e.g. "is:open p:1 #home due:<7d".
  query text not null default '' check (char_length(query) <= 500),
  group_by text not null default 'none' check (group_by in ('none', 'status', 'priority', 'project', 'section', 'due')),
  sort_by text not null default 'manual' check (sort_by in ('manual', 'due', 'start', 'priority', 'created', 'title')),
  -- Optional: a view inside one project.
  project_id uuid references os.projects (id) on delete cascade,
  sort_key double precision not null default extract(epoch from clock_timestamp()),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger task_sections_touch before update on os.task_sections for each row execute function app.touch_updated_at();
create trigger task_views_touch before update on os.task_views for each row execute function app.touch_updated_at();

alter table os.task_sections enable row level security;
alter table os.task_deps enable row level security;
alter table os.task_views enable row level security;
create policy owner_all on os.task_sections for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.task_deps for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.task_views for all to authenticated using (app.is_owner()) with check (app.is_owner());
revoke all on os.task_sections, os.task_deps, os.task_views from public, anon;
grant select, insert, update, delete on os.task_sections, os.task_deps, os.task_views to authenticated;

insert into app.schema_version (version, note) values (24, 'tasks: sections, subtasks, order, start dates, dependencies, saved views');
