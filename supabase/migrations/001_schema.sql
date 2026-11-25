-- ═══════════════════════════════════════════════════════════════════════════
-- Scillarick's Perfumery — POS database, part 1: tables
--
-- Run the migrations in order in the Supabase SQL editor (or `supabase db push`):
--   001_schema.sql  →  002_functions.sql  →  003_security.sql  →  (optional) seed.sql
--
-- Design notes
--  • Catalogue is "product → variants". A perfume is a product, each bottle
--    size is a variant. Price, cost, barcode and stock live on the variant.
--    This is the same shape a web shop needs, so the website can read the
--    same tables later (see `publish_online` / `slug`).
--  • Stock is a ledger (`stock_movements`) plus a running balance
--    (`product_variants.on_hand`). Both are changed only by stock_move(), in
--    one transaction, so they cannot drift apart. Every movement has a unique
--    source key, so a retried request can never deduct twice.
--  • Money is numeric(12,2) in GHS. Prices are always read from the database
--    when a sale is created. The client never supplies a price.
--  • Every table has RLS enabled and NO policies, and anon/authenticated have
--    no grants (003_security.sql). Only the server (service role) can reach
--    the data. The website will get its own narrow views/functions.
-- ═══════════════════════════════════════════════════════════════════════════

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ─── Shop settings (exactly one row) ───────────────────────────────────────
create table if not exists settings (
  id                   boolean primary key default true check (id),
  shop_name            text    not null default 'Scillarick''s Perfumery',
  address              text,
  phone                text,
  receipt_footer       text    not null default 'Thank you for shopping with us.',
  allow_negative_stock boolean not null default false,
  idle_lock_minutes    int     not null default 10 check (idle_lock_minutes between 1 and 120),
  updated_at           timestamptz not null default now()
);
insert into settings default values on conflict do nothing;

-- ─── Staff ─────────────────────────────────────────────────────────────────
create table if not exists staff (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (length(trim(name)) between 1 and 80),
  username        text not null check (username ~ '^[a-z0-9._-]{3,30}$'),
  pin_hash        text not null,                        -- bcrypt, never the PIN
  role            text not null check (role in ('owner', 'manager', 'cashier')),
  is_active       boolean not null default true,
  failed_attempts int  not null default 0,
  locked_until    timestamptz,
  session_version int  not null default 1,              -- bump = every session of this person is dead
  last_login_at   timestamptz,
  created_at      timestamptz not null default now()
);
create unique index if not exists staff_username_key on staff (lower(username));

-- Failed/successful logins, for per-address throttling.
create table if not exists login_attempts (
  id       bigint generated always as identity primary key,
  ip       text not null,
  username text,
  success  boolean not null,
  at       timestamptz not null default now()
);
create index if not exists login_attempts_ip_at on login_attempts (ip, at);

-- ─── Audit log (append-only) ───────────────────────────────────────────────
create table if not exists audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor_id   uuid references staff(id) on delete set null,
  actor_name text,
  action     text not null,                 -- e.g. sale.void, stock.adjust, staff.pin_reset
  entity     text,
  entity_id  text,
  meta       jsonb not null default '{}'
);
create index if not exists audit_log_at on audit_log (at desc);

create or replace function audit_log_is_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_log is append-only';
end $$;

drop trigger if exists audit_log_no_change on audit_log;
create trigger audit_log_no_change
  before update or delete on audit_log
  for each row execute function audit_log_is_append_only();

-- ─── Catalogue ─────────────────────────────────────────────────────────────
create table if not exists categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  sort_order int  not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists categories_name_key on categories (lower(name));

create table if not exists products (
  id             uuid primary key default gen_random_uuid(),
  category_id    uuid references categories(id) on delete set null,
  name           text not null check (length(trim(name)) > 0),
  brand          text,
  gender         text check (gender in ('women', 'men', 'unisex')),
  description    text,
  image_url      text,
  slug           text,                            -- for the future website
  publish_online boolean not null default false,  -- for the future website
  is_active      boolean not null default true,   -- archived products keep their sales history
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index if not exists products_slug_key on products (slug) where slug is not null;
create index if not exists products_category on products (category_id);

create table if not exists product_variants (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references products(id) on delete cascade,
  size_label  text not null check (length(trim(size_label)) > 0),  -- "100ml", "Decant 10ml", "Gift set"
  sku         text,
  barcode     text,
  price       numeric(12,2) not null check (price >= 0),
  cost        numeric(12,2) not null default 0 check (cost >= 0),  -- weighted average, updated on receive
  on_hand     int  not null default 0,                              -- maintained only by stock_move()
  low_level   int  not null default 3 check (low_level >= 0),       -- "running low" at or below this
  track_stock boolean not null default true,
  is_active   boolean not null default true,
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists variants_product_size on product_variants (product_id, lower(size_label));
create unique index if not exists variants_sku_key      on product_variants (lower(sku))  where sku is not null;
create unique index if not exists variants_barcode_key  on product_variants (barcode)     where barcode is not null;

-- ─── Suppliers and goods received ──────────────────────────────────────────
create table if not exists suppliers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  phone      text,
  note       text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists suppliers_name_key on suppliers (lower(name));

create table if not exists purchases (
  id          uuid primary key default gen_random_uuid(),
  supplier_id uuid references suppliers(id) on delete set null,
  reference   text,                                  -- supplier invoice number
  note        text,
  received_by uuid references staff(id) on delete set null,
  received_at timestamptz not null default now()
);

create table if not exists purchase_lines (
  id          uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references purchases(id) on delete cascade,
  variant_id  uuid not null references product_variants(id),
  qty         int  not null check (qty > 0),
  unit_cost   numeric(12,2) not null check (unit_cost >= 0)
);
create index if not exists purchase_lines_purchase on purchase_lines (purchase_id);

-- ─── Stock ledger ──────────────────────────────────────────────────────────
create table if not exists stock_movements (
  id            uuid primary key default gen_random_uuid(),
  variant_id    uuid not null references product_variants(id),
  qty           int  not null check (qty <> 0),      -- + in, − out
  kind          text not null check (kind in
                  ('receive', 'sale', 'sale_void', 'count', 'damage', 'return', 'manual')),
  source_type   text not null,                       -- purchase | sale | adjust
  source_id     text not null,
  unit_cost     numeric(12,2),
  balance_after int,
  staff_id      uuid references staff(id) on delete set null,
  note          text,
  at            timestamptz not null default now(),
  unique (kind, source_type, source_id, variant_id)  -- the "never twice" guarantee
);
create index if not exists stock_movements_variant_at on stock_movements (variant_id, at desc);

-- ─── Customers (optional on a sale; the website will share this table) ─────
create table if not exists customers (
  id                uuid primary key default gen_random_uuid(),
  name              text,
  phone             text not null check (phone ~ '^0[0-9]{9}$'),
  email             text,
  marketing_opt_in  boolean not null default false,
  opt_in_at         timestamptz,
  created_at        timestamptz not null default now()
);
create unique index if not exists customers_phone_key on customers (phone);

-- ─── Cash drawer shifts ────────────────────────────────────────────────────
create table if not exists shifts (
  id            uuid primary key default gen_random_uuid(),
  staff_id      uuid not null references staff(id),
  opened_at     timestamptz not null default now(),
  opening_float numeric(12,2) not null default 0 check (opening_float >= 0),
  closed_at     timestamptz,
  counted_cash  numeric(12,2) check (counted_cash >= 0),
  expected_cash numeric(12,2),
  variance      numeric(12,2),
  note          text
);
-- one open shift per person
create unique index if not exists shifts_one_open on shifts (staff_id) where closed_at is null;

-- ─── Sales ─────────────────────────────────────────────────────────────────
create table if not exists receipt_counters (
  business_date date primary key,
  last_no       int  not null
);

create table if not exists sales (
  id          uuid primary key default gen_random_uuid(),
  client_ref  uuid not null unique,                 -- idempotency key from the till
  receipt_no  text unique,                          -- given once paid, e.g. SC-261125-004
  status      text not null check (status in ('pending_payment', 'paid', 'voided', 'cancelled')),
  channel     text not null default 'pos' check (channel in ('pos', 'web')),
  cashier_id  uuid references staff(id) on delete set null,
  shift_id    uuid references shifts(id) on delete set null,
  customer_id uuid references customers(id) on delete set null,
  subtotal    numeric(12,2) not null check (subtotal >= 0),
  discount    numeric(12,2) not null default 0 check (discount >= 0),
  total       numeric(12,2) not null check (total >= 0),
  note        text,
  created_at  timestamptz not null default now(),
  paid_at     timestamptz,
  voided_at   timestamptz,
  voided_by   uuid references staff(id) on delete set null,
  void_reason text,
  check (discount <= subtotal),
  check (total = subtotal - discount)
);
create index if not exists sales_paid_at   on sales (paid_at desc) where status = 'paid';
create index if not exists sales_status    on sales (status, created_at desc);
create index if not exists sales_customer  on sales (customer_id);
create index if not exists sales_shift     on sales (shift_id);

create table if not exists sale_items (
  id           uuid primary key default gen_random_uuid(),
  sale_id      uuid not null references sales(id) on delete cascade,
  variant_id   uuid references product_variants(id) on delete set null,
  product_name text not null,                       -- snapshots: receipts never change
  brand        text,
  size_label   text not null,
  qty          int  not null check (qty > 0),
  unit_price   numeric(12,2) not null check (unit_price >= 0),
  unit_cost    numeric(12,2) not null default 0,
  line_total   numeric(12,2) generated always as (qty * unit_price) stored
);
create index if not exists sale_items_sale    on sale_items (sale_id);
create index if not exists sale_items_variant on sale_items (variant_id);

create table if not exists payments (
  id               uuid primary key default gen_random_uuid(),
  sale_id          uuid not null references sales(id) on delete cascade,
  method           text not null check (method in ('cash', 'momo')),
  amount           numeric(12,2) not null check (amount > 0),
  tendered         numeric(12,2),                   -- cash handed over
  change_given     numeric(12,2),
  status           text not null check (status in ('pending', 'success', 'failed')),
  reference        text unique,                     -- Paystack reference for MoMo
  momo_phone       text,
  provider_channel text,
  failure_reason   text,
  created_at       timestamptz not null default now(),
  confirmed_at     timestamptz
);
create index if not exists payments_sale on payments (sale_id);
