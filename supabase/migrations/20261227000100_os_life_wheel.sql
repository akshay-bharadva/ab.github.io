-- ════════════════════════════════════════════════════════════════════════
-- 0025 · PersonalOS: the life wheel.
--
-- Now and then you rate the areas of your life from 1 to 10 (health, work,
-- money, people…). One row per area per day; rating again the same day
-- replaces it. The admin draws the latest ratings as a wheel, against the
-- time before, and points at the lowest area as a place to start.
-- Same isolation as every os table: no anon grants, owner-with-MFA only.
-- ════════════════════════════════════════════════════════════════════════

create table os.life_ratings (
  id uuid primary key default gen_random_uuid(),
  day date not null default current_date,
  area text not null check (char_length(area) between 1 and 40),
  score smallint not null check (score between 1 and 10),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (day, area)
);
create index life_ratings_day on os.life_ratings (day);

create trigger life_ratings_touch before update on os.life_ratings for each row execute function app.touch_updated_at();

alter table os.life_ratings enable row level security;
create policy owner_all on os.life_ratings for all to authenticated using (app.is_owner()) with check (app.is_owner());
revoke all on os.life_ratings from public, anon;
grant select, insert, update, delete on os.life_ratings to authenticated;

insert into app.schema_version (version, note) values (25, 'life wheel');
