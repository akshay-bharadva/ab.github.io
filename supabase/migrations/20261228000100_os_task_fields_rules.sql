-- ════════════════════════════════════════════════════════════════════════
-- 0026 · PersonalOS: custom fields and automation rules for Tasks.
--
-- Fields: your own columns on every task (a Stage to choose from, a Client,
-- an Estimate, a Waiting-for date, a Billable tick). Definitions live in
-- os.task_fields; each task keeps its values in tasks.fields, keyed by the
-- field's id, so adding a field never alters the table again.
--
-- Rules: "when a task is completed, if it matches +work, create a follow-up
-- due in 3 days". The admin is a static site, so rules run in the browser
-- when you change a task on the Tasks screen; here they're only stored.
-- Same isolation as every os table: no anon grants, owner-with-MFA only.
-- ════════════════════════════════════════════════════════════════════════

create table os.task_fields (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40 and name !~ '[:\s"]'),
  kind text not null check (kind in ('text', 'number', 'select', 'date', 'checkbox')),
  -- For a choice: the choices, in order.
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) <= 30),
  sort_key double precision not null default extract(epoch from clock_timestamp()),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Names are used in filters ("stage:review"), so one per name, whatever the case.
create unique index task_fields_name on os.task_fields (lower(name));

alter table os.tasks
  add column fields jsonb not null default '{}'
  check (jsonb_typeof(fields) = 'object' and pg_column_size(fields) <= 8192);

create table os.task_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  enabled boolean not null default true,
  -- When: created, completed, status (to `trigger_value`), field (`trigger_value` = the field's id).
  trigger text not null check (trigger in ('created', 'completed', 'status', 'field')),
  trigger_value text not null default '' check (char_length(trigger_value) <= 80),
  -- Only if the task matches this filter, in the Tasks filter language.
  condition text not null default '' check (char_length(condition) <= 500),
  -- Then: a list of actions, e.g. [{"type":"add_tag","value":"client"}].
  actions jsonb not null default '[]' check (jsonb_typeof(actions) = 'array' and jsonb_array_length(actions) between 1 and 10),
  -- Optional: only for tasks in one project.
  project_id uuid references os.projects (id) on delete cascade,
  runs integer not null default 0 check (runs >= 0),
  last_run_at timestamptz,
  sort_key double precision not null default extract(epoch from clock_timestamp()),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Saved views can group by a field too: "field:<its id>".
alter table os.task_views drop constraint task_views_group_by_check;
alter table os.task_views add constraint task_views_group_by_check
  check (group_by in ('none', 'status', 'priority', 'project', 'section', 'due') or group_by ~ '^field:[0-9a-f-]{36}$');

create trigger task_fields_touch before update on os.task_fields for each row execute function app.touch_updated_at();
create trigger task_rules_touch before update on os.task_rules for each row execute function app.touch_updated_at();

alter table os.task_fields enable row level security;
alter table os.task_rules enable row level security;
create policy owner_all on os.task_fields for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.task_rules for all to authenticated using (app.is_owner()) with check (app.is_owner());
revoke all on os.task_fields, os.task_rules from public, anon;
grant select, insert, update, delete on os.task_fields, os.task_rules to authenticated;

insert into app.schema_version (version, note) values (26, 'tasks: custom fields and automation rules');
