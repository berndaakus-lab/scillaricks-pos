-- ═══════════════════════════════════════════════════════════════════════════
-- Scillarick's Perfumery — POS database, part 5: debtors ("pay later")
-- Run AFTER 001–004. Safe to re-run. Only ADDS things, so the app keeps working
-- before and after.
--
-- How it works
--  • A credit sale is a normal completed sale: the bottles leave the shelf and it gets
--    a receipt number. What is not paid at the counter becomes a `debts` row.
--  • A repayment is money from one person. It is shared over their debts, the one
--    due first first (`debt_allocations`), so every cedi can be traced.
--  • Only these functions change debts, each in one transaction.
-- ═══════════════════════════════════════════════════════════════════════════

alter table settings add column if not exists credit_limit numeric(12,2) not null default 0 check (credit_limit >= 0); -- 0 = no limit
alter table settings add column if not exists credit_days  int           not null default 14 check (credit_days between 1 and 180);

create table if not exists debts (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references customers(id),
  sale_id      uuid unique references sales(id) on delete cascade,   -- null = owed from before the POS
  amount       numeric(12,2) not null check (amount > 0),
  paid_amount  numeric(12,2) not null default 0,
  due_date     date not null,
  status       text not null default 'open' check (status in ('open', 'settled', 'written_off', 'cancelled')),
  note         text,
  created_by   uuid references staff(id) on delete set null,
  approved_by  uuid references staff(id) on delete set null,
  created_at   timestamptz not null default now(),
  closed_at    timestamptz,
  closed_by    uuid references staff(id) on delete set null,
  close_reason text,
  check (paid_amount >= 0 and paid_amount <= amount)
);
create index if not exists debts_customer on debts (customer_id, status);
create index if not exists debts_open_due on debts (due_date) where status = 'open';

create table if not exists debt_repayments (
  id             uuid primary key default gen_random_uuid(),
  client_ref     uuid not null unique,                       -- idempotency key from the till
  customer_id    uuid not null references customers(id),
  amount         numeric(12,2) not null check (amount > 0),
  method         text not null check (method in ('cash', 'momo')),
  status         text not null check (status in ('pending', 'success', 'failed', 'reversed')),
  reference      text unique,                                -- Paystack reference for MoMo
  momo_phone     text,
  shift_id       uuid references shifts(id) on delete set null,
  received_by    uuid references staff(id) on delete set null,
  created_at     timestamptz not null default now(),
  confirmed_at   timestamptz,
  failure_reason text,
  reversed_at    timestamptz,
  reversed_by    uuid references staff(id) on delete set null,
  reverse_reason text
);
create index if not exists debt_repayments_customer on debt_repayments (customer_id, created_at desc);
create index if not exists debt_repayments_shift    on debt_repayments (shift_id);

create table if not exists debt_allocations (
  repayment_id uuid not null references debt_repayments(id) on delete cascade,
  debt_id      uuid not null references debts(id) on delete cascade,
  amount       numeric(12,2) not null check (amount > 0),
  primary key (repayment_id, debt_id)
);

create or replace function customer_owes(p_customer uuid)
returns numeric language sql stable as $$
  select coalesce(sum(amount - paid_amount), 0) from debts where customer_id = p_customer and status = 'open'
$$;

-- ─── Sell on credit ────────────────────────────────────────────────────────
-- p_approver is the owner/manager who allowed it (the cashier themselves if they may).
-- p_deposit is cash paid now (0 or less than the total).
create or replace function create_credit_sale(
  p_cashier uuid, p_approver uuid, p_client_ref uuid, p_items jsonb, p_discount numeric,
  p_phone text, p_name text, p_deposit numeric, p_due date, p_note text default null
) returns uuid language plpgsql set search_path = public as $$
declare
  v_sale uuid; v_status text; v_total numeric(12,2); v_customer uuid;
  v_deposit numeric(12,2) := round(coalesce(p_deposit, 0), 2);
  v_owed numeric(12,2); v_already numeric(12,2); v_limit numeric(12,2);
begin
  select id into v_sale from sales where client_ref = p_client_ref;
  if found then return v_sale; end if;

  if p_phone is null or coalesce(trim(p_name), '') = '' then raise exception 'CREDIT_NEEDS_CUSTOMER'; end if;
  if p_due is null or p_due < business_date() or p_due > business_date() + 365 then raise exception 'INVALID_DUE_DATE'; end if;

  -- create_sale checks the cart, prices and stock; as "pending" it takes no money and no stock yet.
  v_sale := create_sale(p_cashier, p_client_ref, p_items, p_discount, p_phone, p_name, false,
                        'momo', null, 'pending_payment', p_note);
  select status, total, customer_id into v_status, v_total, v_customer from sales where id = v_sale for update;
  if v_status <> 'pending_payment' then return v_sale; end if;

  if v_deposit < 0 or v_deposit >= v_total then raise exception 'DEPOSIT_TOO_BIG'; end if;
  v_owed := v_total - v_deposit;

  perform 1 from customers where id = v_customer for update;   -- two tills can't both pass the limit
  select credit_limit into v_limit from settings;
  v_already := customer_owes(v_customer);
  if v_limit > 0 and v_already + v_owed > v_limit then
    raise exception 'CREDIT_LIMIT:%:%', v_already, v_limit;
  end if;

  delete from payments where sale_id = v_sale;
  if v_deposit > 0 then
    insert into payments (sale_id, method, amount, tendered, change_given, status, confirmed_at)
    values (v_sale, 'cash', v_deposit, v_deposit, 0, 'success', now());
  end if;
  update sales set status = 'paid', paid_at = now(), receipt_no = next_receipt_no() where id = v_sale;
  perform apply_sale_stock(v_sale);

  insert into debts (customer_id, sale_id, amount, due_date, created_by, approved_by)
  values (v_customer, v_sale, v_owed, p_due, p_cashier, p_approver);
  perform audit(p_approver, 'debt.create', 'sale', v_sale::text,
                jsonb_build_object('owed', v_owed, 'due', p_due, 'sold_by', p_cashier));
  return v_sale;
end $$;

-- Money someone already owed before the POS.
create or replace function add_opening_debt(p_actor uuid, p_phone text, p_name text, p_amount numeric, p_due date, p_note text)
returns uuid language plpgsql set search_path = public as $$
declare v_customer uuid; v_id uuid;
begin
  if p_phone is null or coalesce(trim(p_name), '') = '' then raise exception 'CREDIT_NEEDS_CUSTOMER'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'INVALID_TOTAL'; end if;
  insert into customers (phone, name) values (p_phone, trim(p_name))
  on conflict (phone) do update set name = coalesce(customers.name, excluded.name)
  returning id into v_customer;
  insert into debts (customer_id, amount, due_date, note, created_by, approved_by)
  values (v_customer, round(p_amount, 2), p_due, nullif(trim(p_note), ''), p_actor, p_actor)
  returning id into v_id;
  perform audit(p_actor, 'debt.opening', 'debt', v_id::text, jsonb_build_object('amount', p_amount));
  return v_id;
end $$;

-- ─── Repayments ────────────────────────────────────────────────────────────
create or replace function allocate_repayment(p_repayment uuid)
returns void language plpgsql set search_path = public as $$
declare r debt_repayments; d record; v_left numeric(12,2); v_take numeric(12,2);
begin
  select * into r from debt_repayments where id = p_repayment;
  v_left := r.amount;
  for d in
    select id, amount - paid_amount as due from debts
    where customer_id = r.customer_id and status = 'open'
    order by due_date, created_at, id for update
  loop
    exit when v_left <= 0;
    v_take := least(v_left, d.due);
    insert into debt_allocations (repayment_id, debt_id, amount) values (r.id, d.id, v_take);
    update debts set paid_amount = paid_amount + v_take,
                     status    = case when paid_amount + v_take >= amount then 'settled' else 'open' end,
                     closed_at = case when paid_amount + v_take >= amount then now() end
    where id = d.id;
    v_left := v_left - v_take;
  end loop;
  -- Can only happen if a late MoMo approval arrives after the debt was already cleared: keep a trace.
  if v_left > 0 then
    perform audit(r.received_by, 'debt.overpaid', 'repayment', r.id::text, jsonb_build_object('extra', v_left));
  end if;
end $$;

-- cash is recorded at once; momo waits as 'pending' until confirm_repayment().
create or replace function create_repayment(p_staff uuid, p_client_ref uuid, p_customer uuid, p_amount numeric, p_method text)
returns uuid language plpgsql set search_path = public as $$
declare v_id uuid; v_amount numeric(12,2) := round(coalesce(p_amount, 0), 2); v_owes numeric(12,2); v_shift uuid;
begin
  select id into v_id from debt_repayments where client_ref = p_client_ref;
  if found then return v_id; end if;
  if p_method not in ('cash', 'momo') then raise exception 'INVALID_STATUS'; end if;

  perform 1 from customers where id = p_customer for update;
  if not found then raise exception 'CREDIT_NEEDS_CUSTOMER'; end if;
  v_owes := customer_owes(p_customer);
  if v_amount <= 0 or v_amount > v_owes then raise exception 'OVERPAY:%', v_owes; end if;

  select id into v_shift from shifts where staff_id = p_staff and closed_at is null;
  insert into debt_repayments (client_ref, customer_id, amount, method, status, shift_id, received_by, confirmed_at)
  values (p_client_ref, p_customer, v_amount, p_method,
          case when p_method = 'cash' then 'success' else 'pending' end,
          v_shift, p_staff, case when p_method = 'cash' then now() end)
  returning id into v_id;

  if p_method = 'cash' then perform allocate_repayment(v_id); end if;
  return v_id;
end $$;

-- Safe to call twice (screen poll + Paystack webhook). A 'failed' one is accepted: the money is real.
create or replace function confirm_repayment(p_repayment uuid)
returns boolean language plpgsql set search_path = public as $$
declare v_status text; v_customer uuid;
begin
  select status, customer_id into v_status, v_customer from debt_repayments where id = p_repayment for update;
  if not found or v_status not in ('pending', 'failed') then return false; end if;
  perform 1 from customers where id = v_customer for update;
  update debt_repayments set status = 'success', confirmed_at = now(), failure_reason = null where id = p_repayment;
  perform allocate_repayment(p_repayment);
  return true;
end $$;

create or replace function fail_repayment(p_repayment uuid, p_reason text)
returns boolean language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  update debt_repayments set status = 'failed', failure_reason = left(p_reason, 200)
  where id = p_repayment and status = 'pending' returning id into v_id;
  return v_id is not null;
end $$;

-- A cash repayment typed by mistake. MoMo cannot be "undone": that money really arrived.
create or replace function reverse_repayment(p_repayment uuid, p_actor uuid, p_reason text)
returns void language plpgsql set search_path = public as $$
declare r debt_repayments; a record;
begin
  select * into r from debt_repayments where id = p_repayment for update;
  if not found or r.status <> 'success' or r.method <> 'cash' then raise exception 'CANNOT_REVERSE'; end if;
  for a in select debt_id, amount from debt_allocations where repayment_id = p_repayment loop
    update debts set paid_amount = paid_amount - a.amount,
                     status    = case when status = 'settled' then 'open' else status end,
                     closed_at = case when status = 'settled' then null else closed_at end
    where id = a.debt_id;
  end loop;
  delete from debt_allocations where repayment_id = p_repayment;
  update debt_repayments set status = 'reversed', reversed_at = now(), reversed_by = p_actor, reverse_reason = left(trim(p_reason), 200)
  where id = p_repayment;
  perform audit(p_actor, 'debt.repayment_reverse', 'repayment', p_repayment::text,
                jsonb_build_object('amount', r.amount, 'reason', p_reason));
end $$;

create or replace function write_off_debt(p_debt uuid, p_actor uuid, p_reason text)
returns void language plpgsql set search_path = public as $$
declare v_left numeric(12,2);
begin
  update debts set status = 'written_off', closed_at = now(), closed_by = p_actor, close_reason = left(trim(p_reason), 200)
  where id = p_debt and status = 'open'
  returning amount - paid_amount into v_left;
  if v_left is null then raise exception 'CANNOT_WRITE_OFF'; end if;
  perform audit(p_actor, 'debt.write_off', 'debt', p_debt::text, jsonb_build_object('amount', v_left, 'reason', p_reason));
end $$;

-- ─── Existing functions, now debt-aware ────────────────────────────────────

-- Voiding a credit sale cancels the debt. Not allowed once money has been paid against it.
create or replace function void_sale(p_sale uuid, p_actor uuid, p_approver uuid, p_reason text)
returns void language plpgsql as $$
declare v_id uuid; v_total numeric;
begin
  perform 1 from debts where sale_id = p_sale and paid_amount > 0 for update;
  if found then raise exception 'DEBT_HAS_PAYMENTS'; end if;

  update sales set status = 'voided', voided_at = now(), voided_by = p_approver, void_reason = left(trim(p_reason), 300)
  where id = p_sale and status = 'paid'
  returning id, total into v_id, v_total;
  if v_id is null then raise exception 'CANNOT_VOID'; end if;

  update debts set status = 'cancelled', closed_at = now(), closed_by = p_approver, close_reason = 'sale voided'
  where sale_id = p_sale and status in ('open', 'written_off');

  perform apply_sale_stock(p_sale, true);
  perform audit(p_approver, 'sale.void', 'sale', p_sale::text,
                jsonb_build_object('total', v_total, 'reason', p_reason, 'requested_by', p_actor));
end $$;

-- Cash in the drawer = cash taken for sales + cash taken for old debts.
create or replace function shift_cash_sales(p_shift uuid)
returns numeric language sql stable as $$
  select
    (select coalesce(sum(p.amount), 0) from payments p join sales s on s.id = p.sale_id
      where s.shift_id = p_shift and s.status = 'paid' and p.method = 'cash' and p.status = 'success')
  + (select coalesce(sum(amount), 0) from debt_repayments
      where shift_id = p_shift and method = 'cash' and status = 'success')
$$;

-- Same report as 002, plus money given on credit, collected, and still owed.
create or replace function report_summary(p_from date, p_to date)
returns jsonb language sql stable as $$
  with s as (
    select * from sales where status = 'paid' and business_date(paid_at) between p_from and p_to
  ),
  items as (
    select i.* from sale_items i join s on s.id = i.sale_id
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'sales_count', (select count(*) from s),
    'gross',       (select coalesce(sum(total), 0) from s),
    'discounts',   (select coalesce(sum(discount), 0) from s),
    'units',       (select coalesce(sum(qty), 0) from items),
    'cogs',        (select coalesce(sum(qty * unit_cost), 0) from items),
    'voids', (
      select jsonb_build_object('count', count(*), 'total', coalesce(sum(total), 0))
      from sales where status = 'voided' and business_date(voided_at) between p_from and p_to
    ),
    'credit', jsonb_build_object(
      'given',     (select coalesce(sum(d.amount), 0) from debts d join s on s.id = d.sale_id),
      'collected', (select coalesce(sum(amount), 0) from debt_repayments
                     where status = 'success' and business_date(confirmed_at) between p_from and p_to),
      'owed_now',  (select coalesce(sum(amount - paid_amount), 0) from debts where status = 'open'),
      'overdue_now', (select coalesce(sum(amount - paid_amount), 0) from debts where status = 'open' and due_date < business_date())
    ),
    'by_method', coalesce((
      select jsonb_agg(jsonb_build_object('method', m.method, 'amount', m.amount, 'count', m.n) order by m.amount desc)
      from (
        select p.method, sum(p.amount) as amount, count(*) as n
        from payments p join s on s.id = p.sale_id where p.status = 'success' group by p.method
      ) m
    ), '[]'),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object('date', d.day, 'total', coalesce(t.total, 0), 'count', coalesce(t.n, 0)) order by d.day)
      from generate_series(p_from, p_to, interval '1 day') as g(day_ts)
      cross join lateral (select g.day_ts::date as day) d
      left join (
        select business_date(paid_at) as day, sum(total) as total, count(*) as n from s group by 1
      ) t on t.day = d.day
    ), '[]'),
    'top_items', coalesce((
      select jsonb_agg(jsonb_build_object('name', x.product_name, 'size', x.size_label, 'qty', x.qty, 'amount', x.amount))
      from (
        select product_name, size_label, sum(qty) as qty, sum(line_total) as amount
        from items group by product_name, size_label order by sum(qty) desc, sum(line_total) desc limit 8
      ) x
    ), '[]'),
    'by_cashier', coalesce((
      select jsonb_agg(jsonb_build_object('name', c.name, 'count', c.n, 'total', c.total) order by c.total desc)
      from (
        select coalesce(st.name, 'Unknown') as name, count(*) as n, sum(s.total) as total
        from s left join staff st on st.id = s.cashier_id group by st.name
      ) c
    ), '[]'),
    'stock', (
      select jsonb_build_object(
        'low',   count(*) filter (where on_hand > 0 and on_hand <= low_level),
        'out',   count(*) filter (where on_hand <= 0),
        'units', coalesce(sum(greatest(on_hand, 0)), 0),
        'value_at_cost', coalesce(sum(greatest(on_hand, 0) * cost), 0)
      )
      from product_variants v join products p on p.id = v.product_id
      where v.track_stock and v.is_active and p.is_active
    )
  )
$$;

-- One row per person who owes, for the Debtors page.
create or replace view debtors with (security_invoker = true) as
  select c.id as customer_id, c.name, c.phone,
         sum(d.amount - d.paid_amount) as owes,
         min(d.due_date)               as oldest_due,
         count(*)                      as open_debts
  from debts d join customers c on c.id = d.customer_id
  where d.status = 'open'
  group by c.id, c.name, c.phone;

-- ─── Lock down the new things (same rule as 003: server only) ──────────────
alter table debts            enable row level security;
alter table debt_repayments  enable row level security;
alter table debt_allocations enable row level security;
revoke all on debts, debt_repayments, debt_allocations, debtors from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant all on debts, debt_repayments, debt_allocations, debtors to service_role;
grant execute on all functions in schema public to service_role;
