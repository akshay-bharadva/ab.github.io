-- ════════════════════════════════════════════════════════════════════════
-- 0012 · PersonalOS: Learning. Design: docs/ARCHITECTURE.md §11.4.
--
-- Subjects hold topics. Each topic carries its own spaced-repetition
-- schedule (due_on, interval_days, ease, reps, lapses), updated by the app
-- after each review (src/lib/os/learning.ts), and every review is logged.
-- Study sessions record time spent. Same isolation as every os table.
-- ════════════════════════════════════════════════════════════════════════

create table os.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  color text not null default 'blue' check (color in ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table os.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references os.subjects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  notes_md text not null default '' check (char_length(notes_md) <= 100000),
  status text not null default 'learning' check (status in ('learning', 'paused', 'mastered')),
  confidence smallint check (confidence between 1 and 5),
  -- Spaced repetition: a new topic is due at once; reviews move due_on on.
  due_on date not null default current_date,
  interval_days int not null default 0 check (interval_days between 0 and 3650),
  ease numeric(4, 2) not null default 2.50 check (ease between 1.30 and 5.00),
  reps int not null default 0 check (reps >= 0),
  lapses int not null default 0 check (lapses >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index topics_subject on os.topics (subject_id);
create index topics_due on os.topics (due_on) where status = 'learning';

create table os.reviews (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references os.topics (id) on delete cascade,
  reviewed_at timestamptz not null default now(),
  -- 0 again · 1 hard · 2 good · 3 easy
  grade smallint not null check (grade between 0 and 3),
  interval_days int not null check (interval_days between 0 and 3650),
  created_at timestamptz not null default now()
);
create index reviews_topic on os.reviews (topic_id);
create index reviews_when on os.reviews (reviewed_at);

create table os.study_sessions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references os.topics (id) on delete cascade,
  studied_on date not null default current_date,
  minutes int not null check (minutes between 1 and 1440),
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index study_sessions_topic on os.study_sessions (topic_id);

create trigger subjects_touch before update on os.subjects for each row execute function app.touch_updated_at();
create trigger topics_touch before update on os.topics for each row execute function app.touch_updated_at();
create trigger study_sessions_touch before update on os.study_sessions for each row execute function app.touch_updated_at();

alter table os.subjects enable row level security;
alter table os.topics enable row level security;
alter table os.reviews enable row level security;
alter table os.study_sessions enable row level security;
create policy owner_all on os.subjects for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.topics for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.reviews for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.study_sessions for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.subjects, os.topics, os.reviews, os.study_sessions from public, anon;
grant select, insert, update, delete on os.subjects, os.topics, os.reviews, os.study_sessions to authenticated;

insert into app.schema_version (version, note) values (11, 'personal os: learning');
