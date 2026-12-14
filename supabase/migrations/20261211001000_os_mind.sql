-- ════════════════════════════════════════════════════════════════════════
-- 0014 · PersonalOS: Mind (core). Design: docs/ARCHITECTURE.md §11.4.
--
-- checkins: one a day (mood, energy, feeling words, a line).
-- mind_entries: what each tool records (Let it pass, Untangle, Ground me,
--   Fear of losing someone, FOMO check). The common parts are columns; the
--   tool's own fields are a small JSON object, validated by the app
--   (src/lib/os/mind.ts) and bounded here.
-- worries: parked for Worry time, then kept (→ a task), let go, or done.
-- support_contacts: who to reach when it's hard ("Need help now?").
-- Owner with MFA only, like every os table. Nothing here is a diagnosis.
-- ════════════════════════════════════════════════════════════════════════

create table os.checkins (
  id uuid primary key default gen_random_uuid(),
  day date not null unique,
  mood smallint not null check (mood between 1 and 5),
  energy smallint check (energy between 1 and 5),
  feelings text[] not null default '{}' check (cardinality(feelings) <= 12 and char_length(array_to_string(feelings, '|')) <= 400),
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table os.mind_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('pass', 'untangle', 'ground', 'folp', 'fomo')),
  thought text not null default '' check (char_length(thought) <= 2000),
  -- How strongly it's believed or felt, 0–100, before and after the tool.
  before smallint check (before between 0 and 100),
  after smallint check (after between 0 and 100),
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index mind_entries_kind on os.mind_entries (kind, created_at desc);

create table os.worries (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 1 and 500),
  status text not null default 'parked' check (status in ('parked', 'kept', 'let_go', 'done')),
  task_id uuid references os.tasks (id) on delete set null,
  note text not null default '' check (char_length(note) <= 1000),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint worries_resolved check ((status = 'parked') = (resolved_at is null))
);
create index worries_parked on os.worries (created_at) where status = 'parked';

create table os.support_contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  -- A phone number or an https link; shown as text otherwise.
  detail text not null default '' check (char_length(detail) <= 200 and detail !~* '^\s*(javascript|data|vbscript):'),
  kind text not null default 'friend' check (kind in ('crisis', 'friend', 'professional', 'other')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger checkins_touch before update on os.checkins for each row execute function app.touch_updated_at();
create trigger mind_entries_touch before update on os.mind_entries for each row execute function app.touch_updated_at();
create trigger worries_touch before update on os.worries for each row execute function app.touch_updated_at();
create trigger support_contacts_touch before update on os.support_contacts for each row execute function app.touch_updated_at();

alter table os.checkins enable row level security;
alter table os.mind_entries enable row level security;
alter table os.worries enable row level security;
alter table os.support_contacts enable row level security;
create policy owner_all on os.checkins for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.mind_entries for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.worries for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.support_contacts for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.checkins, os.mind_entries, os.worries, os.support_contacts from public, anon;
grant select, insert, update, delete on os.checkins, os.mind_entries, os.worries, os.support_contacts to authenticated;

insert into app.schema_version (version, note) values (13, 'personal os: mind');
