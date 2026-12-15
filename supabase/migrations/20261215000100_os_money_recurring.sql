-- ════════════════════════════════════════════════════════════════════════
-- 0023 · PersonalOS: Money, recurring. Design: docs/ARCHITECTURE.md §11.4.
--
-- Repeating money in or out: rent, salary, subscriptions. A rule says what,
-- how often (every N weeks, months or years from start_on) and when it's
-- next due (next_on). Nothing runs on a server: the admin lists what's due
-- and the owner adds it (a normal transaction, linked by recurring_id) or
-- skips it; either moves next_on on. The forecast reads the same rules.
-- Same isolation as every os table: no anon grants, owner-with-MFA only.
-- ════════════════════════════════════════════════════════════════════════

create table os.recurring (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references os.accounts (id) on delete cascade,
  amount numeric(14, 2) not null check (amount <> 0),
  payee text not null check (char_length(payee) between 1 and 200),
  category_id uuid references os.categories (id) on delete set null,
  note text not null default '' check (char_length(note) <= 1000),
  cadence text not null default 'monthly' check (cadence in ('weekly', 'monthly', 'yearly')),
  every int not null default 1 check (every between 1 and 52),
  start_on date not null,
  next_on date not null,
  end_on date,
  paused boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recurring_dates check (next_on >= start_on and (end_on is null or end_on >= start_on))
);
create index recurring_next on os.recurring (next_on);

-- Which rule a transaction came from, so a rule can show its history.
alter table os.transactions add column recurring_id uuid references os.recurring (id) on delete set null;
create index transactions_recurring on os.transactions (recurring_id) where recurring_id is not null;

create trigger recurring_touch before update on os.recurring for each row execute function app.touch_updated_at();

alter table os.recurring enable row level security;
create policy owner_all on os.recurring for all to authenticated using (app.is_owner()) with check (app.is_owner());
revoke all on os.recurring from public, anon;
grant select, insert, update, delete on os.recurring to authenticated;

insert into app.schema_version (version, note) values (23, 'money: recurring');
