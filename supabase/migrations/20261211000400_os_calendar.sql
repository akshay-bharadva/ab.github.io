-- ════════════════════════════════════════════════════════════════════════
-- 0008 · PersonalOS: Calendar. Design: docs/ARCHITECTURE.md §11.4.
--
-- Timed events have starts_at/ends_at (timestamptz). All-day events have
-- start_on/end_on (dates, inclusive), so they don't move between time zones.
-- Repeats use a subset of iCalendar RRULE (FREQ, INTERVAL, BYDAY, COUNT,
-- UNTIL), expanded in the browser; a skipped occurrence is a row in
-- event_exceptions keyed by the day it would have started.
-- Same isolation as every os table: no anon grants, owner-with-MFA only.
-- ════════════════════════════════════════════════════════════════════════

create table os.calendars (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  color text not null default 'blue' check (color in ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink')),
  visible boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table os.events (
  id uuid primary key default gen_random_uuid(),
  calendar_id uuid not null references os.calendars (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  all_day boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  start_on date,
  end_on date,
  location text not null default '' check (char_length(location) <= 200),
  notes text not null default '' check (char_length(notes) <= 10000),
  rrule text check (
    char_length(rrule) <= 200
    and rrule ~ '^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;(INTERVAL=[1-9][0-9]{0,2}|BYDAY=(MO|TU|WE|TH|FR|SA|SU)(,(MO|TU|WE|TH|FR|SA|SU)){0,6}|COUNT=[1-9][0-9]{0,3}|UNTIL=[0-9]{8}))*$'
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_times check (
    case when all_day
      then start_on is not null and end_on >= start_on and starts_at is null and ends_at is null
      else starts_at is not null and ends_at > starts_at and start_on is null and end_on is null
    end
  )
);
create index events_calendar on os.events (calendar_id);

create table os.event_exceptions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references os.events (id) on delete cascade,
  -- The local day the skipped occurrence would have started on.
  occurrence_on date not null,
  created_at timestamptz not null default now(),
  unique (event_id, occurrence_on)
);

create trigger calendars_touch before update on os.calendars for each row execute function app.touch_updated_at();
create trigger events_touch before update on os.events for each row execute function app.touch_updated_at();

alter table os.calendars enable row level security;
alter table os.events enable row level security;
alter table os.event_exceptions enable row level security;
create policy owner_all on os.calendars for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.events for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.event_exceptions for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.calendars, os.events, os.event_exceptions from public, anon;
grant select, insert, update, delete on os.calendars, os.events, os.event_exceptions to authenticated;

insert into app.schema_version (version, note) values (7, 'personal os: calendar');
