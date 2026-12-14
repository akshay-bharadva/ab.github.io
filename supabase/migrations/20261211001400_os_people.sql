-- ════════════════════════════════════════════════════════════════════════
-- 0018 · PersonalOS: People and Boundaries. Design: docs/ARCHITECTURE.md §11.
--
-- people: a private address book for the people who matter: how to reach
--   them, birthday (year optional), how often you'd like to be in touch.
-- interactions: time together or in touch, how you felt after (drained,
--   neutral, energised) and who reached out. Framed as where your energy
--   goes, never as ranking people.
-- boundaries / boundary_logs: your boundaries, words to say them, and the
--   moments one was tested: what you did and how it felt, to practise
--   rather than ruminate.
-- Owner with MFA only, like every os table.
-- ════════════════════════════════════════════════════════════════════════

create table os.people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  relation text not null default '' check (char_length(relation) <= 60),
  contact text not null default '' check (char_length(contact) <= 200 and contact !~* '^\s*(javascript|data|vbscript):'),
  birth_month smallint check (birth_month between 1 and 12),
  birth_day smallint check (birth_day between 1 and 31),
  birth_year smallint check (birth_year between 1900 and 2100),
  -- Reach out at least every n days; null for "no nudge".
  reach_every_days int check (reach_every_days between 1 and 365),
  notes text not null default '' check (char_length(notes) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint people_birthday check (
    (birth_month is null) = (birth_day is null)
    and (birth_year is null or birth_month is not null)
    and (birth_day is null or birth_day <= (array[31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])[birth_month])
  )
);

create table os.interactions (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references os.people (id) on delete cascade,
  day date not null default current_date,
  kind text not null default 'met' check (kind in ('met', 'call', 'message', 'other')),
  -- How you felt after: -1 drained · 0 neutral · 1 energised.
  feeling smallint check (feeling between -1 and 1),
  initiated text check (initiated in ('me', 'them', 'both')),
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index interactions_person_day on os.interactions (person_id, day desc);

create table os.boundaries (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  why text not null default '' check (char_length(why) <= 2000),
  -- What to say, in your own words.
  script text not null default '' check (char_length(script) <= 1000),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table os.boundary_logs (
  id uuid primary key default gen_random_uuid(),
  boundary_id uuid references os.boundaries (id) on delete set null,
  -- Kept so the log still reads well after a boundary is deleted.
  title text not null check (char_length(title) between 1 and 200),
  person_id uuid references os.people (id) on delete set null,
  day date not null default current_date,
  what_happened text not null default '' check (char_length(what_happened) <= 2000),
  response text not null check (response in ('held', 'partly', 'not_this_time')),
  -- How you felt afterwards, 1 (awful) to 5 (good).
  feeling smallint check (feeling between 1 and 5),
  next_time text not null default '' check (char_length(next_time) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index boundary_logs_day on os.boundary_logs (day desc);

create trigger people_touch before update on os.people for each row execute function app.touch_updated_at();
create trigger interactions_touch before update on os.interactions for each row execute function app.touch_updated_at();
create trigger boundaries_touch before update on os.boundaries for each row execute function app.touch_updated_at();
create trigger boundary_logs_touch before update on os.boundary_logs for each row execute function app.touch_updated_at();

alter table os.people enable row level security;
alter table os.interactions enable row level security;
alter table os.boundaries enable row level security;
alter table os.boundary_logs enable row level security;
create policy owner_all on os.people for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.interactions for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.boundaries for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.boundary_logs for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.people, os.interactions, os.boundaries, os.boundary_logs from public, anon;
grant select, insert, update, delete on os.people, os.interactions, os.boundaries, os.boundary_logs to authenticated;

insert into app.schema_version (version, note) values (17, 'personal os: people and boundaries');
