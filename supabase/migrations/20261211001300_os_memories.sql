-- ════════════════════════════════════════════════════════════════════════
-- 0017 · PersonalOS: Memories and future. Design: docs/ARCHITECTURE.md §11.
--
-- memories: dated moments with up to 20 photos from Drive (os.files ids;
--   a photo deleted in Drive simply stops showing).
-- future_letters: letters to future you. Sealed until open_on: the body
--   can't be changed once written, and the app only loads it on that day.
-- looking_forward: things to look forward to, optionally turned into a
--   memory once they've happened.
-- Owner with MFA only, like every os table.
-- ════════════════════════════════════════════════════════════════════════

create table os.memories (
  id uuid primary key default gen_random_uuid(),
  day date not null default current_date,
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 20000),
  photo_ids uuid[] not null default '{}' check (cardinality(photo_ids) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index memories_day on os.memories (day desc);

create table os.future_letters (
  id uuid primary key default gen_random_uuid(),
  written_on date not null default current_date,
  open_on date not null,
  subject text not null check (char_length(subject) between 1 and 200),
  body text not null check (char_length(body) between 1 and 20000),
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint future_letters_later check (open_on > written_on)
);

create table os.looking_forward (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  day date,
  done_at timestamptz,
  memory_id uuid references os.memories (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A sealed letter stays as written, and opens only on its day. "Today" allows
-- for time zones up to 14 hours ahead of UTC, so it opens on the morning of
-- that day wherever you are.
create function os.letters_sealed() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.subject is distinct from old.subject or new.body is distinct from old.body
     or new.open_on is distinct from old.open_on or new.written_on is distinct from old.written_on then
    raise exception 'a letter can''t be changed once it''s sealed' using errcode = 'check_violation';
  end if;
  if new.opened_at is not null and old.opened_at is null and old.open_on > (now() + interval '14 hours')::date then
    raise exception 'this letter opens on %', old.open_on using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function os.letters_sealed() from public, anon, authenticated;

create trigger future_letters_sealed before update on os.future_letters for each row execute function os.letters_sealed();
create trigger memories_touch before update on os.memories for each row execute function app.touch_updated_at();
create trigger future_letters_touch before update on os.future_letters for each row execute function app.touch_updated_at();
create trigger looking_forward_touch before update on os.looking_forward for each row execute function app.touch_updated_at();

alter table os.memories enable row level security;
alter table os.future_letters enable row level security;
alter table os.looking_forward enable row level security;
create policy owner_all on os.memories for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.future_letters for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.looking_forward for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.memories, os.future_letters, os.looking_forward from public, anon;
grant select, insert, update, delete on os.memories, os.future_letters, os.looking_forward to authenticated;

insert into app.schema_version (version, note) values (16, 'personal os: memories and future');
