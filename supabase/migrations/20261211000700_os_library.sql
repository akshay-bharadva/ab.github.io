-- ════════════════════════════════════════════════════════════════════════
-- 0011 · PersonalOS: Library. Design: docs/ARCHITECTURE.md §11.4.
--
-- Things to read, watch or take (sources) and what you kept from them
-- (highlights). Starting and finishing dates follow the status, like
-- tasks.completed_at. Links must be http(s), so a stored link can never be
-- a javascript: URL. Same isolation as every os table.
-- ════════════════════════════════════════════════════════════════════════

create table os.sources (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'book' check (kind in ('book', 'article', 'video', 'course', 'podcast')),
  title text not null check (char_length(title) between 1 and 300),
  author text not null default '' check (char_length(author) <= 200),
  url text check (url ~ '^https?://[^\s]+$' and char_length(url) <= 2000),
  status text not null default 'want' check (status in ('want', 'reading', 'done', 'dropped')),
  rating smallint check (rating between 1 and 5),
  started_on date,
  finished_on date,
  tags text[] not null default '{}',
  notes_md text not null default '' check (char_length(notes_md) <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint source_dates check (finished_on is null or started_on is null or finished_on >= started_on)
);
create index sources_status on os.sources (status);

create table os.highlights (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references os.sources (id) on delete cascade,
  quote text not null check (char_length(quote) between 1 and 5000),
  note text not null default '' check (char_length(note) <= 5000),
  location text not null default '' check (char_length(location) <= 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index highlights_source on os.highlights (source_id);

-- Moving to "reading" stamps the start (if unset); "done" stamps the finish;
-- going back to "want" clears both. Dates you set by hand are kept.
create or replace function os.source_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status = 'want' then
      new.started_on := null;
      new.finished_on := null;
    elsif new.status = 'reading' then
      new.started_on := coalesce(new.started_on, current_date);
      new.finished_on := null;
    elsif new.status = 'done' then
      new.started_on := coalesce(new.started_on, current_date);
      new.finished_on := coalesce(new.finished_on, current_date);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function os.source_dates() from public, anon, authenticated;
create trigger sources_dates before insert or update on os.sources for each row execute function os.source_dates();

create trigger sources_touch before update on os.sources for each row execute function app.touch_updated_at();
create trigger highlights_touch before update on os.highlights for each row execute function app.touch_updated_at();

alter table os.sources enable row level security;
alter table os.highlights enable row level security;
create policy owner_all on os.sources for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.highlights for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.sources, os.highlights from public, anon;
grant select, insert, update, delete on os.sources, os.highlights to authenticated;

insert into app.schema_version (version, note) values (10, 'personal os: library');
