-- ════════════════════════════════════════════════════════════════════════
-- 0009 · PersonalOS: Money. Design: docs/ARCHITECTURE.md §11.4.
--
-- Accounts, categories, transactions and monthly budgets. Amounts are
-- numeric(14,2), never float: negative is money out, positive is money in.
-- A transfer is two transactions (one per account) sharing a transfer_id;
-- deleting either side deletes both. Balance = opening_balance + sum(amount).
-- Same isolation as every os table: no anon grants, owner-with-MFA only.
-- ════════════════════════════════════════════════════════════════════════

create table os.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  type text not null default 'checking' check (type in ('cash', 'checking', 'savings', 'credit', 'investment', 'loan', 'other')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  institution text not null default '' check (char_length(institution) <= 80),
  opening_balance numeric(14, 2) not null default 0,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table os.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  kind text not null default 'expense' check (kind in ('income', 'expense')),
  color text not null default 'gray' check (color in ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (name, kind)
);

create table os.transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references os.accounts (id) on delete cascade,
  date date not null,
  amount numeric(14, 2) not null check (amount <> 0),
  payee text not null default '' check (char_length(payee) <= 200),
  category_id uuid references os.categories (id) on delete set null,
  note text not null default '' check (char_length(note) <= 1000),
  transfer_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A transfer moves money between your own accounts: it isn't spending.
  constraint transfer_uncategorised check (transfer_id is null or category_id is null)
);
create index transactions_account_date on os.transactions (account_id, date);
create index transactions_date on os.transactions (date);
create index transactions_transfer on os.transactions (transfer_id) where transfer_id is not null;

create table os.budgets (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references os.categories (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(14, 2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (category_id, month)
);

-- Deleting one side of a transfer (or its account) deletes the other side,
-- so balances never show half a transfer. Runs as the caller, under RLS.
create or replace function os.transfer_delete_pair()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.transfer_id is not null then
    delete from os.transactions where transfer_id = old.transfer_id and id <> old.id;
  end if;
  return old;
end;
$$;
revoke all on function os.transfer_delete_pair() from public, anon, authenticated;
create trigger transactions_transfer_pair after delete on os.transactions
  for each row execute function os.transfer_delete_pair();

create trigger accounts_touch before update on os.accounts for each row execute function app.touch_updated_at();
create trigger categories_touch before update on os.categories for each row execute function app.touch_updated_at();
create trigger transactions_touch before update on os.transactions for each row execute function app.touch_updated_at();
create trigger budgets_touch before update on os.budgets for each row execute function app.touch_updated_at();

alter table os.accounts enable row level security;
alter table os.categories enable row level security;
alter table os.transactions enable row level security;
alter table os.budgets enable row level security;
create policy owner_all on os.accounts for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.categories for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.transactions for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy owner_all on os.budgets for all to authenticated using (app.is_owner()) with check (app.is_owner());

revoke all on os.accounts, os.categories, os.transactions, os.budgets from public, anon;
grant select, insert, update, delete on os.accounts, os.categories, os.transactions, os.budgets to authenticated;

insert into app.schema_version (version, note) values (8, 'personal os: money');
