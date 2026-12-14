-- ════════════════════════════════════════════════════════════════════════
-- 0016 · PersonalOS: Drive. Design: docs/ARCHITECTURE.md §11.4.
--
-- Files live in a private Storage bucket, os-files, each object named by
-- its os.files id (a UUID), so names, folders and moves are metadata only
-- and nothing about a file shows in its storage key. Only the owner with
-- MFA can read or write the bucket, like every os table.
-- Free tier: 1 GB in all, 50 MB a file (the bucket's limit).
-- ════════════════════════════════════════════════════════════════════════

create table os.folders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80 and name !~ '[/\\]'),
  -- A folder can't be deleted while it holds anything (the app empties it first).
  parent_id uuid references os.folders (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint folders_unique_name unique nulls not distinct (parent_id, name)
);

-- No folder may end up inside itself.
create function os.folders_no_cycle() returns trigger
language plpgsql set search_path = '' as $$
declare p uuid := new.parent_id; depth int := 0;
begin
  while p is not null loop
    if p = new.id then
      raise exception 'a folder can''t go inside itself' using errcode = '23514';
    end if;
    depth := depth + 1;
    if depth > 32 then
      raise exception 'folders are nested too deeply' using errcode = '23514';
    end if;
    select parent_id into p from os.folders where id = p;
  end loop;
  return new;
end $$;
revoke all on function os.folders_no_cycle() from public, anon, authenticated;

create table os.files (
  -- Also the object's name in the os-files bucket.
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references os.folders (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 255 and name !~ '[/\\]'),
  mime text not null default 'application/octet-stream' check (char_length(mime) <= 255),
  size bigint not null default 0 check (size between 0 and 52428800),
  width int check (width between 1 and 100000),
  height int check (height between 1 and 100000),
  -- 'uploading' until the bytes are stored; an upload cut short stays visible so it can be removed.
  status text not null default 'uploading' check (status in ('uploading', 'ready')),
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index files_folder on os.files (folder_id);

create trigger folders_no_cycle before insert or update of parent_id on os.folders for each row execute function os.folders_no_cycle();
create trigger folders_touch before update on os.folders for each row execute function app.touch_updated_at();
create trigger files_touch before update on os.files for each row execute function app.touch_updated_at();

alter table os.folders enable row level security;
alter table os.files enable row level security;
create policy owner_all on os.folders for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.files for all to authenticated using (app.is_owner()) with check (app.is_owner());
revoke all on os.folders, os.files from public, anon;
grant select, insert, update, delete on os.folders, os.files to authenticated;

-- ── The bucket ────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('os-files', 'os-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists os_files_owner on storage.objects;
create policy os_files_owner on storage.objects for all to authenticated
  using (bucket_id = 'os-files' and app.is_owner())
  with check (bucket_id = 'os-files' and app.is_owner() and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');

insert into app.schema_version (version, note) values (15, 'personal os: drive');
