-- ═══════════════════════════════════════════════════════════════════════════
-- Scillarick's online shop: database additions.
-- Run ONCE in the Supabase SQL editor of the SAME project the POS uses, after the
-- POS migrations 001–007. Safe to re-run.
--
-- It only ADDS new tables and functions (all named web_*). It does not alter any
-- POS table or replace any POS function, so the till behaves exactly as before.
--
-- How stock stays in step with the till
--  • There is one stock number (product_variants.on_hand), shared by both.
--  • Starting a payment takes the bottles off at once (through the POS stock ledger),
--    so the till cannot sell them to someone else while the customer is paying.
--  • Not paid within the hold time → the bottles go back.
--  • Paid → a normal sale (channel 'web') appears in the POS under Sales and Reports.
--  • Pay on delivery: the bottles stay off until staff record the money (→ sale) or cancel.
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists web_zones (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 80),
  fee        numeric(12,2) not null check (fee >= 0),
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

-- The on/off switch on /manage (one row). The shop starts OFF until someone switches it on.
create table if not exists web_settings (
  id      boolean primary key default true check (id),
  is_open boolean not null default false
);
insert into web_settings default values on conflict do nothing;

-- The promo set on /manage (one row): a banner and a percentage off everything bought online.
-- The till's own prices are not touched.
create table if not exists web_promo (
  id         boolean primary key default true check (id),
  is_on      boolean not null default false,
  message    text check (length(message) <= 120),
  percent    int not null default 0 check (percent between 0 and 90),
  starts_on  date,
  ends_on    date,
  image_path text,
  updated_at timestamptz not null default now()
);
insert into web_promo default values on conflict do nothing;

-- Public-read bucket for the banner picture. Only the server can write to it.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('web-banners', 'web-banners', true, 2097152, array['image/jpeg'])
    on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg'];
  end if;
end $$;

-- Every product on the till is shown online unless it is listed here.
create table if not exists web_hidden_products (
  product_id uuid primary key references products(id) on delete cascade
);

create table if not exists web_orders (
  id           uuid primary key default gen_random_uuid(),
  number       bigint generated always as identity (start with 1001),
  token        text not null unique,               -- the customer's private link
  reference    text not null unique,               -- Paystack reference
  pay_url      text,                               -- Paystack page, to come back to
  status       text not null default 'pending'
               check (status in ('pending', 'paid', 'ready', 'completed', 'cancelled', 'expired', 'problem')),
  customer_name text not null,
  phone        text not null check (phone ~ '^0[0-9]{9}$'),
  fulfilment   text not null check (fulfilment in ('delivery', 'pickup')),
  zone_name    text,
  address      text,
  subtotal     numeric(12,2) not null check (subtotal > 0),
  delivery_fee numeric(12,2) not null default 0 check (delivery_fee >= 0),
  total        numeric(12,2) not null check (total = subtotal + delivery_fee),
  sale_id      uuid references sales(id) on delete set null,
  problem      text,
  ip           text,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  paid_at      timestamptz
);
create index if not exists web_orders_status on web_orders (status, created_at desc);
create index if not exists web_orders_phone  on web_orders (phone, created_at desc);
create index if not exists web_orders_ip     on web_orders (ip, created_at desc);

-- Pay on delivery (added after the first version; safe on a database that already has web_orders).
--   cod = ordered, not sent · cod_out = sent, money not yet received
alter table web_orders add column if not exists pay_method text not null default 'online'
  check (pay_method in ('online', 'delivery'));
alter table web_orders drop constraint if exists web_orders_status_check;
alter table web_orders add constraint web_orders_status_check
  check (status in ('pending', 'cod', 'cod_out', 'paid', 'ready', 'completed', 'cancelled', 'expired', 'problem'));

-- Promo discount (added later). The order's lines keep the till's prices; the discount is kept apart,
-- and lands on the till's sale as a discount.
alter table web_orders add column if not exists discount numeric(12,2) not null default 0 check (discount >= 0);
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.web_orders'::regclass and contype = 'c'
           and pg_get_constraintdef(oid) like '%delivery_fee%' and pg_get_constraintdef(oid) like '%total%' loop
    execute format('alter table public.web_orders drop constraint %I', c);
  end loop;
end $$;
alter table web_orders add constraint web_orders_total_check check (total = subtotal - discount + delivery_fee);

create table if not exists web_order_lines (
  order_id     uuid not null references web_orders(id) on delete cascade,
  variant_id   uuid not null,
  product_name text not null,
  brand        text,
  size_label   text not null,
  qty          int  not null check (qty > 0),
  unit_price   numeric(12,2) not null check (unit_price >= 0),
  unit_cost    numeric(12,2) not null default 0,
  held         boolean not null default false,     -- stock was taken for this line
  primary key (order_id, variant_id)
);

-- Give the held bottles back. Only an order with no money received can be released.
create or replace function web_release(p_order uuid, p_status text)
returns boolean language plpgsql set search_path = public as $$
declare r record;
begin
  update web_orders set status = p_status where id = p_order and status in ('pending', 'cod', 'cod_out');
  if not found then return false; end if;
  for r in select variant_id, qty from web_order_lines where order_id = p_order and held order by variant_id loop
    if exists (select 1 from product_variants where id = r.variant_id) then
      perform stock_move(r.variant_id, r.qty, 'sale_void', 'web_order', p_order::text, null, 'Online order not paid');
    end if;
  end loop;
  return true;
end $$;

create or replace function web_expire_orders()
returns int language plpgsql set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from web_orders where status = 'pending' and expires_at < now() for update skip locked loop
    if web_release(r.id, 'expired') then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- The percentage off that applies today (Ghana time). 0 when there is no promo.
create or replace function web_promo_percent()
returns int language sql stable set search_path = public as $$
  select coalesce((select percent from web_promo
                   where is_on and (starts_on is null or business_date() >= starts_on)
                               and (ends_on is null or business_date() <= ends_on)), 0)
$$;

-- p_items: [{variant_id, qty}]. Prices come from the database, never from the browser.
-- p_pay: 'online' (Paystack, now) or 'delivery' (when it arrives).
drop function if exists web_place_order(text, text, text, text, uuid, text, jsonb, text);
create or replace function web_place_order(
  p_token text, p_name text, p_phone text, p_fulfilment text, p_zone uuid, p_address text,
  p_items jsonb, p_ip text, p_pay text default 'online'
) returns uuid language plpgsql set search_path = public as $$
declare
  v_id uuid := gen_random_uuid();
  v_req jsonb; v_want int; v_found int; v_subtotal numeric(12,2); v_fee numeric(12,2) := 0; v_zone text; rec record;
  v_pct int := web_promo_percent(); v_discount numeric(12,2);
begin
  perform web_expire_orders();

  -- A bot must not be able to take everything off the shelf.
  if (select count(*) from web_orders where ip = p_ip and created_at > now() - interval '1 hour') >= 8
     or (select count(*) from web_orders where phone = p_phone and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'TOO_MANY';
  end if;
  -- Trying again replaces the same visitor's unpaid order.
  for rec in select id from web_orders where status = 'pending' and phone = p_phone and ip = p_ip loop
    perform web_release(rec.id, 'cancelled');
  end loop;
  if (select count(*) from web_orders where status = 'pending') >= 30 then raise exception 'BUSY'; end if;
  -- Nothing is paid up front on these, so they are limited more tightly.
  if p_pay = 'delivery' then
    if p_fulfilment <> 'delivery' then raise exception 'COD_DELIVERY_ONLY'; end if;
    if (select count(*) from web_orders where status in ('cod', 'cod_out') and (phone = p_phone or ip = p_ip)) >= 2 then
      raise exception 'COD_OPEN';
    end if;
    if (select count(*) from web_orders where status in ('cod', 'cod_out')) >= 20 then raise exception 'BUSY'; end if;
  elsif p_pay is distinct from 'online' then
    raise exception 'BAD_PAY';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('variant_id', t.vid, 'qty', t.q)), '[]') into v_req
  from (
    select (x->>'variant_id')::uuid as vid, sum((x->>'qty')::int) as q
    from jsonb_array_elements(coalesce(p_items, '[]')) x group by 1
  ) t;
  v_want := jsonb_array_length(v_req);
  if v_want = 0 then raise exception 'EMPTY_CART'; end if;
  if v_want > 10 or exists (select 1 from jsonb_to_recordset(v_req) as r(variant_id uuid, qty int)
                            where r.qty is null or r.qty <= 0 or r.qty > 10) then
    raise exception 'INVALID_QTY';
  end if;

  -- Same lock order as the till's create_sale, so the two can never sell the same last bottle.
  perform 1 from product_variants v
  join jsonb_to_recordset(v_req) as r(variant_id uuid, qty int) on r.variant_id = v.id
  order by v.id for update of v;

  select count(*), sum(v.price * r.qty), sum((v.price - round(v.price * (100 - v_pct) / 100, 2)) * r.qty)
  into v_found, v_subtotal, v_discount
  from jsonb_to_recordset(v_req) as r(variant_id uuid, qty int)
  join product_variants v on v.id = r.variant_id and v.is_active
  join products p on p.id = v.product_id and p.is_active
  where not exists (select 1 from web_hidden_products h where h.product_id = p.id);
  if v_found <> v_want or v_subtotal <= 0 then raise exception 'ITEM_UNAVAILABLE'; end if;

  -- The shop never sells what is not on the shelf, whatever the till's settings say.
  select p.name || ' ' || v.size_label as label, greatest(v.on_hand, 0) as left_qty into rec
  from jsonb_to_recordset(v_req) as q(variant_id uuid, qty int)
  join product_variants v on v.id = q.variant_id
  join products p on p.id = v.product_id
  where v.track_stock and v.on_hand < q.qty
  limit 1;
  if found then raise exception 'OUT_OF_STOCK:%:%', rec.label, rec.left_qty; end if;

  if p_fulfilment = 'delivery' then
    select name, fee into v_zone, v_fee from web_zones where id = p_zone and is_active;
    if not found then raise exception 'NO_ZONE'; end if;
    if coalesce(trim(p_address), '') = '' then raise exception 'NO_ADDRESS'; end if;
  elsif p_fulfilment <> 'pickup' then
    raise exception 'NO_ZONE';
  end if;

  insert into web_orders (id, token, reference, customer_name, phone, fulfilment, zone_name, address,
                          subtotal, discount, delivery_fee, total, ip, expires_at, pay_method, status)
  values (v_id, p_token, 'SCW-' || replace(v_id::text, '-', ''), left(trim(p_name), 80), p_phone, p_fulfilment,
          v_zone, case when p_fulfilment = 'delivery' then left(trim(p_address), 200) end,
          v_subtotal, v_discount, v_fee, v_subtotal - v_discount + v_fee, p_ip, now() + interval '20 minutes',
          p_pay, case when p_pay = 'delivery' then 'cod' else 'pending' end);

  insert into web_order_lines (order_id, variant_id, product_name, brand, size_label, qty, unit_price, unit_cost, held)
  select v_id, v.id, p.name, p.brand, v.size_label, q.qty, v.price, v.cost, v.track_stock
  from jsonb_to_recordset(v_req) as q(variant_id uuid, qty int)
  join product_variants v on v.id = q.variant_id
  join products p on p.id = v.product_id;

  for rec in select variant_id, qty from web_order_lines where order_id = v_id and held order by variant_id loop
    perform stock_move(rec.variant_id, -rec.qty, 'sale', 'web_order', v_id::text, null, 'Online order');
  end loop;
  return v_id;
end $$;

-- Writes the till's records for an order whose money is in. It does not move stock.
-- The sale is for the products only. The delivery fee stays on the order, so the
-- till's sales and profit figures are not inflated by rider money.
create or replace function web_make_sale(p_order uuid, p_method text, p_reference text, p_channel text, p_cashier uuid)
returns uuid language plpgsql set search_path = public as $$
declare o web_orders%rowtype; v_sale uuid; v_customer uuid;
begin
  select * into o from web_orders where id = p_order;

  insert into customers (phone, name) values (o.phone, o.customer_name)
  on conflict (phone) do update set name = coalesce(customers.name, excluded.name)
  returning id into v_customer;

  insert into sales (client_ref, status, channel, cashier_id, customer_id, subtotal, discount, total, note, receipt_no, paid_at)
  values (o.id, 'paid', 'web', p_cashier, v_customer, o.subtotal, o.discount, o.subtotal - o.discount, 'Online order W-' || o.number,
          next_receipt_no(), now())
  returning id into v_sale;

  insert into sale_items (sale_id, variant_id, product_name, brand, size_label, qty, unit_price, unit_cost)
  select v_sale, l.variant_id, l.product_name, l.brand, l.size_label, l.qty, l.unit_price, l.unit_cost
  from web_order_lines l join product_variants v on v.id = l.variant_id
  where l.order_id = o.id;

  insert into payments (sale_id, method, amount, tendered, change_given, status, reference, momo_phone, provider_channel, confirmed_at)
  values (v_sale, p_method, o.subtotal - o.discount,
          case when p_method = 'cash' then o.subtotal - o.discount end, case when p_method = 'cash' then 0 end,
          'success', p_reference, case when p_method = 'momo' then o.phone end, p_channel, now());
  return v_sale;
end $$;

-- Staff record the money for a pay-on-delivery order. A MoMo transaction ID is checked by the
-- till's own rule, so one message cannot pay for two things.
create or replace function web_cod_paid(p_order uuid, p_method text, p_reference text, p_actor uuid)
returns void language plpgsql set search_path = public as $$
declare o web_orders%rowtype; v_sale uuid; v_ref text;
begin
  select * into o from web_orders where id = p_order for update;
  if not found or o.status not in ('cod', 'cod_out') then raise exception 'BAD_STATUS'; end if;
  if p_method = 'momo' then v_ref := claim_momo_ref(p_reference);
  elsif p_method is distinct from 'cash' then raise exception 'BAD_PAY';
  end if;

  v_sale := web_make_sale(o.id, p_method, v_ref, case when p_method = 'momo' then 'manual' end, p_actor);
  update web_orders set status = 'completed', sale_id = v_sale, paid_at = now() where id = o.id;
  perform audit(p_actor, 'web_order.cod_paid', 'web_order', p_order::text,
                jsonb_build_object('method', p_method, 'total', o.total, 'reference', v_ref));
end $$;

-- Called only after the server has confirmed the payment with Paystack. Safe to call twice
-- (the customer's return page and the Paystack webhook both do). Returns the order status.
create or replace function web_mark_paid(p_reference text, p_pesewas bigint)
returns text language plpgsql set search_path = public as $$
declare o web_orders%rowtype; v_sale uuid; v_retake boolean := false;
begin
  select * into o from web_orders where reference = p_reference for update;
  if not found then return null; end if;
  if o.sale_id is not null or o.status not in ('pending', 'expired', 'cancelled') then return o.status; end if;

  if p_pesewas <> round(o.total * 100) then
    perform web_release(o.id, 'cancelled');
    update web_orders set status = 'problem', paid_at = now(),
           problem = 'Paid GHS ' || round(p_pesewas / 100.0, 2) || ' instead of ' || o.total || '. Check Paystack and refund.'
    where id = o.id;
    return 'problem';
  end if;

  -- Paid after the hold ended: the bottles were given back, so they must still be there.
  if o.status <> 'pending' then
    perform 1 from product_variants v join web_order_lines l on l.variant_id = v.id and l.order_id = o.id
    order by v.id for update of v;
    if exists (select 1 from web_order_lines l left join product_variants v on v.id = l.variant_id
               where l.order_id = o.id and (v.id is null or (v.track_stock and v.on_hand < l.qty))) then
      update web_orders set status = 'problem', paid_at = now(),
             problem = 'Paid after the hold ended and the stock is gone. Refund in Paystack.'
      where id = o.id;
      return 'problem';
    end if;
    v_retake := true;
  end if;

  v_sale := web_make_sale(o.id, 'momo', o.reference, 'paystack', null);

  if v_retake then perform apply_sale_stock(v_sale); end if;  -- otherwise the bottles are already off

  update web_orders set status = 'paid', sale_id = v_sale, paid_at = now() where id = o.id;
  return 'paid';
end $$;

create or replace function web_advance_order(p_order uuid, p_status text, p_actor uuid)
returns void language plpgsql set search_path = public as $$
begin
  update web_orders set status = p_status
  where id = p_order
    and ((p_status = 'ready' and status = 'paid') or (p_status = 'completed' and status in ('paid', 'ready'))
         or (p_status = 'cod_out' and status = 'cod'));
  if not found then raise exception 'BAD_STATUS'; end if;
  perform audit(p_actor, 'web_order.' || p_status, 'web_order', p_order::text, '{}');
end $$;

-- Cancel an order. A paid one has its sale voided (the till's own void, so stock returns).
-- The money is NOT sent back automatically: refund it in the Paystack dashboard.
create or replace function web_cancel_order(p_order uuid, p_actor uuid)
returns void language plpgsql set search_path = public as $$
declare o web_orders%rowtype;
begin
  select * into o from web_orders where id = p_order for update;
  if not found or o.status in ('cancelled', 'expired') then raise exception 'BAD_STATUS'; end if;
  if o.status in ('pending', 'cod', 'cod_out') then
    perform web_release(o.id, 'cancelled');
  else
    if o.sale_id is not null and exists (select 1 from sales where id = o.sale_id and status = 'paid') then
      perform void_sale(o.sale_id, p_actor, p_actor, 'Online order cancelled');
    end if;
    update web_orders set status = 'cancelled' where id = o.id;
  end if;
  perform audit(p_actor, 'web_order.cancel', 'web_order', p_order::text, jsonb_build_object('total', o.total));
end $$;

-- ─── Server only, like everything else in this database ─────────────────────
do $$
declare t text;
begin
  foreach t in array array['web_promo', 'web_settings', 'web_zones', 'web_hidden_products', 'web_orders', 'web_order_lines'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'web\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Give unpaid bottles back every 5 minutes, even when nobody is browsing the shop.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('web-expire-orders', '*/5 * * * *', 'select public.web_expire_orders()');
exception when others then
  raise notice 'pg_cron is not available (%). Unpaid orders are still released when the shop is visited.', sqlerrm;
end $$;
