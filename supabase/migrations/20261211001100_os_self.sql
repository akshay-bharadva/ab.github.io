-- ════════════════════════════════════════════════════════════════════════
-- 0015 · PersonalOS: Mind, growing. Design: docs/ARCHITECTURE.md §11.4.
--
-- self_talk: the harsh thing you told yourself, and what you'd say to a
--   friend instead. Pinned phrases come back on low days and in reminders.
-- good_things: three good things, wins, and kind words others said to you.
-- treats / treat_logs: a menu of little treats and when you had one.
-- life_values / identities: what matters to you, and "I'm someone who…"
--   statements, optionally tied to a value and a habit.
-- Owner with MFA only, like every os table.
-- ════════════════════════════════════════════════════════════════════════

create table os.self_talk (
  id uuid primary key default gen_random_uuid(),
  harsh text not null default '' check (char_length(harsh) <= 1000),
  kind text not null check (char_length(kind) between 1 and 300),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table os.good_things (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'good' check (kind in ('good', 'win', 'kind_words')),
  day date not null default current_date,
  text text not null check (char_length(text) between 1 and 1000),
  -- Who said it, for kind words.
  source text not null default '' check (char_length(source) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index good_things_day on os.good_things (day desc);

create table os.treats (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  minutes int not null default 15 check (minutes between 1 and 1440),
  -- 0 free · 1 a little · 2 a splurge
  cost smallint not null default 0 check (cost between 0 and 2),
  -- How much energy it takes: 1 almost none · 2 some · 3 a lot
  energy smallint not null default 1 check (energy between 1 and 3),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table os.treat_logs (
  id uuid primary key default gen_random_uuid(),
  treat_id uuid references os.treats (id) on delete set null,
  -- Kept so the log still reads well after a treat is deleted.
  name text not null check (char_length(name) between 1 and 120),
  day date not null default current_date,
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index treat_logs_day on os.treat_logs (day desc);

create table os.life_values (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  why text not null default '' check (char_length(why) <= 1000),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table os.identities (
  id uuid primary key default gen_random_uuid(),
  -- "I'm someone who…"; the app shows the prefix.
  statement text not null check (char_length(statement) between 1 and 200),
  value_id uuid references os.life_values (id) on delete set null,
  habit_id uuid references os.habits (id) on delete set null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create trigger self_talk_touch before update on os.self_talk for each row execute function app.touch_updated_at();
create trigger good_things_touch before update on os.good_things for each row execute function app.touch_updated_at();
create trigger treats_touch before update on os.treats for each row execute function app.touch_updated_at();
create trigger treat_logs_touch before update on os.treat_logs for each row execute function app.touch_updated_at();
create trigger life_values_touch before update on os.life_values for each row execute function app.touch_updated_at();
create trigger identities_touch before update on os.identities for each row execute function app.touch_updated_at();

alter table os.self_talk enable row level security;
alter table os.good_things enable row level security;
alter table os.treats enable row level security;
alter table os.treat_logs enable row level security;
alter table os.life_values enable row level security;
alter table os.identities enable row level security;
create policy owner_all on os.self_talk for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.good_things for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.treats for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.treat_logs for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.life_values for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.identities for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.self_talk, os.good_things, os.treats, os.treat_logs, os.life_values, os.identities from public, anon;
grant select, insert, update, delete on os.self_talk, os.good_things, os.treats, os.treat_logs, os.life_values, os.identities to authenticated;

insert into app.schema_version (version, note) values (14, 'personal os: mind, growing');
