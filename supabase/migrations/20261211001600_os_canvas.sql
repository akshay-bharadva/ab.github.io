-- ════════════════════════════════════════════════════════════════════════
-- 0020 · PersonalOS: Whiteboard and Mind maps. Design: docs/ARCHITECTURE.md §11.
--
-- boards: Excalidraw drawings. `scene` holds the elements and a few view
--   settings; pictures on a board live in Drive, and `files` maps each of
--   Excalidraw's file ids to the Drive file.
-- mindmaps: a tree of ideas as one JSON array of nodes
--   ({id, text, parent, order, collapsed?, task_id?, note_id?}).
-- Sizes are capped so one runaway drawing can't fill the free database.
-- Owner with MFA only, like every os table.
-- ════════════════════════════════════════════════════════════════════════

create table os.boards (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Untitled board' check (char_length(title) between 1 and 120),
  scene jsonb not null default '{"elements": [], "appState": {}}'::jsonb check (
    jsonb_typeof(scene) = 'object' and jsonb_typeof(scene -> 'elements') = 'array' and octet_length(scene::text) <= 5000000
  ),
  files jsonb not null default '{}'::jsonb check (jsonb_typeof(files) = 'object' and octet_length(files::text) <= 200000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table os.mindmaps (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Untitled map' check (char_length(title) between 1 and 120),
  nodes jsonb not null default '[]'::jsonb check (
    jsonb_typeof(nodes) = 'array' and jsonb_array_length(nodes) <= 2000 and octet_length(nodes::text) <= 1000000
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create trigger boards_touch before update on os.boards for each row execute function app.touch_updated_at();
create trigger mindmaps_touch before update on os.mindmaps for each row execute function app.touch_updated_at();

alter table os.boards enable row level security;
alter table os.mindmaps enable row level security;
create policy owner_all on os.boards for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.mindmaps for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.boards, os.mindmaps from public, anon;
grant select, insert, update, delete on os.boards, os.mindmaps to authenticated;

insert into app.schema_version (version, note) values (19, 'personal os: whiteboard and mind maps');
