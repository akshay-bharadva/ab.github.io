-- ════════════════════════════════════════════════════════════════════════
-- 0019 · PersonalOS: Urges. Design: docs/ARCHITECTURE.md §11.
--
-- urges: anything you want to stop or cut down (scrolling, a substance,
--   spending…), with your reasons and your plan for the hard moments.
-- urge_plans: if-then plans: "If I'm alone at night and feel the pull,
--   then I go for a 10-minute walk."
-- urge_logs: each urge you noticed: how strong before and after, whether
--   you acted on it (a slip), the trigger, place, feeling, what helped and
--   how long you rode it out. Slips are information, not failure: "days
--   free this year" never resets.
-- Owner with MFA only, like every os table.
-- ════════════════════════════════════════════════════════════════════════

create table os.urges (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  goal text not null default 'quit' check (goal in ('quit', 'cut_down')),
  -- Days free count from here.
  started_on date not null default current_date,
  reasons text not null default '' check (char_length(reasons) <= 2000),
  plan text not null default '' check (char_length(plan) <= 2000),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table os.urge_plans (
  id uuid primary key default gen_random_uuid(),
  urge_id uuid not null references os.urges (id) on delete cascade,
  if_text text not null check (char_length(if_text) between 1 and 300),
  then_text text not null check (char_length(then_text) between 1 and 300),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table os.urge_logs (
  id uuid primary key default gen_random_uuid(),
  urge_id uuid not null references os.urges (id) on delete cascade,
  at timestamptz not null default now(),
  before smallint not null check (before between 0 and 10),
  after smallint check (after between 0 and 10),
  acted boolean not null default false,
  trigger text not null default '' check (char_length(trigger) <= 300),
  place text not null default '' check (char_length(place) <= 120),
  feeling text not null default '' check (char_length(feeling) <= 120),
  helped text not null default '' check (char_length(helped) <= 300),
  surfed_seconds int check (surfed_seconds between 0 and 7200),
  plan_id uuid references os.urge_plans (id) on delete set null,
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index urge_logs_urge_at on os.urge_logs (urge_id, at desc);

create trigger urges_touch before update on os.urges for each row execute function app.touch_updated_at();
create trigger urge_plans_touch before update on os.urge_plans for each row execute function app.touch_updated_at();
create trigger urge_logs_touch before update on os.urge_logs for each row execute function app.touch_updated_at();

alter table os.urges enable row level security;
alter table os.urge_plans enable row level security;
alter table os.urge_logs enable row level security;
create policy owner_all on os.urges for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.urge_plans for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.urge_logs for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.urges, os.urge_plans, os.urge_logs from public, anon;
grant select, insert, update, delete on os.urges, os.urge_plans, os.urge_logs to authenticated;

insert into app.schema_version (version, note) values (18, 'personal os: urges');
