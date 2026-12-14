-- ════════════════════════════════════════════════════════════════════════
-- 0020 · PersonalOS: Inventory. Design: docs/ARCHITECTURE.md §11.
--
-- places: where things are kept, nested (room → cupboard → box), up to
--   four levels; deleting a place deletes the places inside it, and the
--   items there become "no place" rather than vanishing.
-- items: what you own: how many, a photo and a receipt (Drive files),
--   price, when bought, warranty end, and who it's lent to (People).
--   A minimum quantity marks it low on stock, which feeds the shopping
--   list; buy_task_id remembers the task made for it, so it isn't added twice.
-- Owner with MFA only, like every os table.
-- ════════════════════════════════════════════════════════════════════════

create table os.places (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  parent_id uuid references os.places (id) on delete cascade,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint places_not_own_parent check (parent_id is distinct from id)
);
create index places_parent on os.places (parent_id);

-- No loops, and no deeper than four levels.
create function os.places_check_tree() returns trigger language plpgsql set search_path = '' as $$
declare cur uuid := new.parent_id; depth int := 1;
begin
  while cur is not null loop
    if cur = new.id then
      raise exception 'a place cannot be inside itself' using errcode = 'check_violation';
    end if;
    depth := depth + 1;
    if depth > 4 then
      raise exception 'places nest at most four levels deep' using errcode = 'check_violation';
    end if;
    select parent_id into cur from os.places where id = cur;
  end loop;
  return new;
end $$;
create trigger places_tree before insert or update of parent_id on os.places for each row execute function os.places_check_tree();

create table os.items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  place_id uuid references os.places (id) on delete set null,
  category text not null default '' check (char_length(category) <= 60),
  quantity numeric(10, 2) not null default 1 check (quantity >= 0),
  unit text not null default '' check (char_length(unit) <= 20),
  -- Low on stock at or below this; null: not tracked.
  min_quantity numeric(10, 2) check (min_quantity >= 0),
  photo_id uuid references os.files (id) on delete set null,
  receipt_id uuid references os.files (id) on delete set null,
  price numeric(14, 2) check (price >= 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  bought_on date,
  warranty_until date,
  -- Deleting the person keeps the item (and when it went), with no borrower.
  lent_to uuid references os.people (id) on delete set null,
  lent_on date,
  buy_task_id uuid references os.tasks (id) on delete set null,
  notes text not null default '' check (char_length(notes) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint items_warranty_after_purchase check (warranty_until is null or bought_on is null or warranty_until >= bought_on)
);
create index items_place on os.items (place_id);
create index items_warranty on os.items (warranty_until) where warranty_until is not null;

create trigger places_touch before update on os.places for each row execute function app.touch_updated_at();
create trigger items_touch before update on os.items for each row execute function app.touch_updated_at();

alter table os.places enable row level security;
alter table os.items enable row level security;
create policy owner_all on os.places for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.items for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.places, os.items from public, anon;
grant select, insert, update, delete on os.places, os.items to authenticated;
revoke all on function os.places_check_tree() from public, anon, authenticated;

insert into app.schema_version (version, note) values (20, 'personal os: inventory');
