-- ═══════════════════════════════════════════════════════════════════════════
-- Scillarick's Perfumery — POS database, part 2: business logic
--
-- All money and stock changes happen in these functions, inside one
-- transaction each. The API layer only validates input and calls them, so the
-- rules cannot be bypassed by a bug in a route.
--
-- Errors are raised as short codes (OUT_OF_STOCK, CASH_SHORT …) that the API
-- turns into friendly messages (src/lib/errors.ts).
-- ═══════════════════════════════════════════════════════════════════════════

-- Accra is UTC+0 all year, but name the zone so it stays correct anywhere.
create or replace function business_date(p_ts timestamptz default now())
returns date language sql stable as $$
  select (p_ts at time zone 'Africa/Accra')::date
$$;

-- Atomic daily receipt number: SC-261125-001, SC-261125-002 …
create or replace function next_receipt_no()
returns text language plpgsql as $$
declare d date := business_date(); n int;
begin
  insert into receipt_counters (business_date, last_no) values (d, 1)
  on conflict (business_date) do update set last_no = receipt_counters.last_no + 1
  returning last_no into n;
  return 'SC-' || to_char(d, 'YYMMDD') || '-' || lpad(n::text, 3, '0');
end $$;

create or replace function audit(p_actor uuid, p_action text, p_entity text, p_entity_id text, p_meta jsonb default '{}')
returns void language sql as $$
  insert into audit_log (actor_id, actor_name, action, entity, entity_id, meta)
  values (p_actor, (select name from staff where id = p_actor), p_action, p_entity, p_entity_id, coalesce(p_meta, '{}'))
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- STAFF, PINS AND LOGIN
-- ═══════════════════════════════════════════════════════════════════════════

-- Owner and managers: 6–8 digits. Cashiers: 4–8. No 0000 / 111111 / 1234 style PINs.
create or replace function pin_policy_ok(p_role text, p_pin text)
returns boolean language sql immutable as $$
  select p_pin ~ '^[0-9]+$'
     and length(p_pin) between (case when p_role in ('owner', 'manager') then 6 else 4 end) and 8
     and p_pin !~ '^(.)\1+$'
     and p_pin not in ('1234', '4321', '1212', '2580', '123456', '654321', '123123', '121212',
                       '112233', '696969', '1234567', '12345678', '123456789')
$$;

create or replace function create_staff(p_name text, p_username text, p_pin text, p_role text, p_actor uuid default null)
returns uuid language plpgsql set search_path = public, extensions as $$
declare v_id uuid;
begin
  if not pin_policy_ok(p_role, p_pin) then raise exception 'WEAK_PIN'; end if;
  begin
    insert into staff (name, username, pin_hash, role)
    values (trim(p_name), lower(trim(p_username)), crypt(p_pin, gen_salt('bf', 10)), p_role)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'USERNAME_TAKEN';
  end;
  perform audit(p_actor, 'staff.create', 'staff', v_id::text, jsonb_build_object('role', p_role, 'username', lower(trim(p_username))));
  return v_id;
end $$;

-- Setting a new PIN ends every open session of that person (session_version).
create or replace function set_staff_pin(p_staff uuid, p_pin text, p_actor uuid default null)
returns void language plpgsql set search_path = public, extensions as $$
declare v_role text;
begin
  select role into v_role from staff where id = p_staff for update;
  if not found then raise exception 'STAFF_NOT_FOUND'; end if;
  if not pin_policy_ok(v_role, p_pin) then raise exception 'WEAK_PIN'; end if;
  update staff set pin_hash = crypt(p_pin, gen_salt('bf', 10)), failed_attempts = 0, locked_until = null,
                   session_version = session_version + 1
  where id = p_staff;
  perform audit(p_actor, 'staff.pin_change', 'staff', p_staff::text, '{}');
end $$;

-- Always returns exactly one row; `status` is ok | invalid | locked | throttled.
-- • 5 wrong PINs lock that login for 10 minutes.
-- • 20 failures from one address in 10 minutes block that address.
-- • An unknown username costs the same time as a wrong PIN (no username probing).
create or replace function verify_pin(p_username text, p_pin text, p_ip text)
returns table (staff_id uuid, name text, role text, session_version int, status text)
language plpgsql set search_path = public, extensions as $$
declare r staff%rowtype; v_fail int; v_ip text := coalesce(nullif(p_ip, ''), 'unknown');
begin
  select count(*) into v_fail from login_attempts
  where ip = v_ip and not success and at > now() - interval '10 minutes';
  if v_fail >= 20 then
    return query select null::uuid, null::text, null::text, null::int, 'throttled'::text;
    return;
  end if;

  select * into r from staff where lower(username) = lower(trim(p_username)) and is_active for update;

  if not found then
    perform crypt(p_pin, gen_salt('bf', 10));          -- equalise timing
    insert into login_attempts (ip, username, success) values (v_ip, left(p_username, 40), false);
    return query select null::uuid, null::text, null::text, null::int, 'invalid'::text;
    return;
  end if;

  if r.locked_until is not null and r.locked_until > now() then
    return query select null::uuid, null::text, null::text, null::int, 'locked'::text;
    return;
  end if;

  if r.pin_hash = crypt(p_pin, r.pin_hash) then
    update staff set failed_attempts = 0, locked_until = null, last_login_at = now() where id = r.id;
    insert into login_attempts (ip, username, success) values (v_ip, left(p_username, 40), true);
    delete from login_attempts where at < now() - interval '2 days';
    perform audit(r.id, 'auth.login', 'staff', r.id::text, jsonb_build_object('ip', v_ip));
    return query select r.id, r.name, r.role, r.session_version, 'ok'::text;
  else
    update staff set failed_attempts = failed_attempts + 1,
                     locked_until = case when failed_attempts + 1 >= 5 then now() + interval '10 minutes' end
    where id = r.id;
    insert into login_attempts (ip, username, success) values (v_ip, left(p_username, 40), false);
    if r.failed_attempts + 1 >= 5 then
      perform audit(r.id, 'auth.locked', 'staff', r.id::text, jsonb_build_object('ip', v_ip));
    end if;
    return query select null::uuid, null::text, null::text, null::int, 'invalid'::text;
  end if;
end $$;

-- A cashier asks an owner/manager to approve something (a void) by typing the
-- manager's PIN on the cashier's session. Wrong guesses count against, and
-- lock, the person asking, so this cannot be used to guess PINs.
-- Returns the approver's id, or null.
create or replace function approve_with_manager_pin(p_requester uuid, p_pin text)
returns uuid language plpgsql set search_path = public, extensions as $$
declare r staff%rowtype; v_approver uuid;
begin
  select * into r from staff where id = p_requester for update;
  if not found or not r.is_active then return null; end if;
  if r.locked_until is not null and r.locked_until > now() then return null; end if;

  select id into v_approver from staff
  where role in ('owner', 'manager') and is_active
    and (locked_until is null or locked_until < now())
    and pin_hash = crypt(p_pin, pin_hash)
  limit 1;

  if v_approver is null then
    update staff set failed_attempts = failed_attempts + 1,
                     locked_until = case when failed_attempts + 1 >= 5 then now() + interval '10 minutes' end
    where id = p_requester;
    return null;
  end if;
  update staff set failed_attempts = 0 where id = p_requester;
  return v_approver;
end $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- STOCK
-- ═══════════════════════════════════════════════════════════════════════════

-- One ledger line + balance change, exactly once per source.
-- Returns false when that source was already applied (a retry).
create or replace function stock_move(
  p_variant uuid, p_qty int, p_kind text, p_source_type text, p_source_id text,
  p_staff uuid, p_note text default null, p_unit_cost numeric default null
) returns boolean language plpgsql as $$
declare v_id uuid; v_after int;
begin
  if p_qty = 0 then return false; end if;
  insert into stock_movements (variant_id, qty, kind, source_type, source_id, staff_id, note, unit_cost)
  values (p_variant, p_qty, p_kind, p_source_type, p_source_id, p_staff, p_note, p_unit_cost)
  on conflict (kind, source_type, source_id, variant_id) do nothing
  returning id into v_id;
  if v_id is null then return false; end if;

  update product_variants set on_hand = on_hand + p_qty, updated_at = now()
  where id = p_variant returning on_hand into v_after;
  update stock_movements set balance_after = v_after where id = v_id;
  return true;
end $$;

-- Goods received from a supplier. Raises stock and updates each size's
-- weighted-average cost. p_lines: [{variant_id, qty, unit_cost}]
create or replace function receive_stock(p_staff uuid, p_supplier uuid, p_reference text, p_note text, p_lines jsonb)
returns uuid language plpgsql as $$
declare
  v_purchase uuid; x jsonb; v_line uuid; v_vid uuid; v_qty int; v_cost numeric(12,2);
  v_on_hand int; v_old_cost numeric(12,2); v_new_cost numeric(12,2); v_base int;
begin
  if jsonb_array_length(coalesce(p_lines, '[]')) = 0 then raise exception 'NOTHING_TO_RECEIVE'; end if;

  insert into purchases (supplier_id, reference, note, received_by)
  values (p_supplier, nullif(trim(p_reference), ''), nullif(trim(p_note), ''), p_staff)
  returning id into v_purchase;

  for x in select * from jsonb_array_elements(p_lines) loop
    v_vid  := (x->>'variant_id')::uuid;
    v_qty  := (x->>'qty')::int;
    v_cost := round((x->>'unit_cost')::numeric, 2);
    if v_qty is null or v_qty <= 0 or v_cost is null or v_cost < 0 then raise exception 'INVALID_QTY'; end if;

    select on_hand, cost into v_on_hand, v_old_cost from product_variants where id = v_vid for update;
    if not found then raise exception 'ITEM_UNAVAILABLE'; end if;

    v_base := greatest(v_on_hand, 0);
    v_new_cost := round((v_base * v_old_cost + v_qty * v_cost) / (v_base + v_qty), 2);

    insert into purchase_lines (purchase_id, variant_id, qty, unit_cost)
    values (v_purchase, v_vid, v_qty, v_cost) returning id into v_line;

    update product_variants set cost = v_new_cost where id = v_vid;
    perform stock_move(v_vid, v_qty, 'receive', 'purchase', v_line::text, p_staff, p_note, v_cost);
  end loop;

  perform audit(p_staff, 'stock.receive', 'purchase', v_purchase::text,
                jsonb_build_object('lines', jsonb_array_length(p_lines), 'reference', p_reference));
  return v_purchase;
end $$;

-- Stock count / damage / customer return / manual correction.
-- Give p_counted (what is physically on the shelf) OR p_delta. Returns the change applied.
create or replace function adjust_stock(p_variant uuid, p_staff uuid, p_kind text, p_delta int, p_counted int, p_note text)
returns int language plpgsql as $$
declare v_cur int; v_delta int; v_kind text := p_kind;
begin
  if v_kind not in ('count', 'damage', 'return', 'manual') then raise exception 'INVALID_KIND'; end if;
  select on_hand into v_cur from product_variants where id = p_variant for update;
  if not found then raise exception 'ITEM_UNAVAILABLE'; end if;

  if p_counted is not null then
    if p_counted < 0 then raise exception 'INVALID_QTY'; end if;
    v_delta := p_counted - v_cur;
    v_kind := 'count';
  else
    v_delta := coalesce(p_delta, 0);
    if v_kind = 'damage' then v_delta := -abs(v_delta);
    elsif v_kind = 'return' then v_delta := abs(v_delta);
    end if;
  end if;
  if v_delta = 0 then return 0; end if;

  perform stock_move(p_variant, v_delta, v_kind, 'adjust', gen_random_uuid()::text, p_staff, nullif(trim(p_note), ''));
  perform audit(p_staff, 'stock.adjust', 'variant', p_variant::text,
                jsonb_build_object('kind', v_kind, 'delta', v_delta, 'was', v_cur, 'note', p_note));
  return v_delta;
end $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- SALES
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function apply_sale_stock(p_sale uuid, p_restore boolean default false)
returns void language plpgsql as $$
declare r record; v_cashier uuid;
begin
  select cashier_id into v_cashier from sales where id = p_sale;
  for r in
    select si.variant_id, si.qty from sale_items si
    join product_variants v on v.id = si.variant_id
    where si.sale_id = p_sale and v.track_stock
    order by si.variant_id
  loop
    perform stock_move(r.variant_id,
                       case when p_restore then r.qty else -r.qty end,
                       case when p_restore then 'sale_void' else 'sale' end,
                       'sale', p_sale::text, v_cashier);
  end loop;
end $$;

-- Create a sale from variant ids and quantities. Prices come from the
-- database. Idempotent on p_client_ref.
--   cash  → paid at once (needs p_tendered >= total), stock taken off
--   momo  → pending_payment; stock/receipt number only when confirm_payment() runs
-- p_items: [{variant_id, qty}]
create or replace function create_sale(
  p_cashier uuid, p_client_ref uuid, p_items jsonb, p_discount numeric,
  p_customer_phone text, p_customer_name text, p_opt_in boolean,
  p_method text, p_tendered numeric, p_status text, p_note text default null
) returns uuid language plpgsql set search_path = public as $$
declare
  v_existing uuid; v_sale uuid; v_shift uuid; v_customer uuid; v_req jsonb;
  v_subtotal numeric(12,2); v_discount numeric(12,2) := round(coalesce(p_discount, 0), 2); v_total numeric(12,2);
  v_want int; v_found int; v_allow_neg boolean; rec record;
begin
  select id into v_existing from sales where client_ref = p_client_ref;
  if found then return v_existing; end if;

  if p_method not in ('cash', 'momo') or (p_method = 'cash') <> (p_status = 'paid')
     or p_status not in ('paid', 'pending_payment') then
    raise exception 'INVALID_STATUS';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('variant_id', t.vid, 'qty', t.q)), '[]') into v_req
  from (
    select (x->>'variant_id')::uuid as vid, sum((x->>'qty')::int) as q
    from jsonb_array_elements(coalesce(p_items, '[]')) x group by 1
  ) t;

  select count(*) into v_want from jsonb_to_recordset(v_req) as r(variant_id uuid, qty int);
  if v_want = 0 then raise exception 'EMPTY_CART'; end if;
  if exists (select 1 from jsonb_to_recordset(v_req) as r(variant_id uuid, qty int)
             where r.qty is null or r.qty <= 0 or r.qty > 999) then
    raise exception 'INVALID_QTY';
  end if;

  -- Lock the bottles being sold, in a fixed order, so two tills can't both sell the last one.
  perform 1 from product_variants v
  join jsonb_to_recordset(v_req) as r(variant_id uuid, qty int) on r.variant_id = v.id
  order by v.id for update of v;

  select count(*), sum(v.price * r.qty) into v_found, v_subtotal
  from jsonb_to_recordset(v_req) as r(variant_id uuid, qty int)
  join product_variants v on v.id = r.variant_id and v.is_active
  join products p on p.id = v.product_id and p.is_active;
  if v_found <> v_want then raise exception 'ITEM_UNAVAILABLE'; end if;

  select allow_negative_stock into v_allow_neg from settings;
  if not coalesce(v_allow_neg, false) then
    for rec in
      select p.name || ' ' || v.size_label as label, greatest(v.on_hand, 0) as left_qty
      from jsonb_to_recordset(v_req) as q(variant_id uuid, qty int)
      join product_variants v on v.id = q.variant_id
      join products p on p.id = v.product_id
      where v.track_stock and v.on_hand < q.qty
      limit 1
    loop
      raise exception 'OUT_OF_STOCK:%:%', rec.label, rec.left_qty;
    end loop;
  end if;

  if v_discount < 0 or v_discount > v_subtotal then raise exception 'INVALID_DISCOUNT'; end if;
  v_total := v_subtotal - v_discount;
  if v_total <= 0 then raise exception 'INVALID_TOTAL'; end if;
  if p_method = 'cash' and (p_tendered is null or p_tendered < v_total or p_tendered > 10000000) then
    raise exception 'CASH_SHORT';
  end if;

  if p_customer_phone is not null then
    insert into customers (phone, name, marketing_opt_in, opt_in_at)
    values (p_customer_phone, nullif(trim(p_customer_name), ''), coalesce(p_opt_in, false),
            case when p_opt_in then now() end)
    on conflict (phone) do update set
      name             = coalesce(customers.name, excluded.name),
      marketing_opt_in = customers.marketing_opt_in or excluded.marketing_opt_in,
      opt_in_at        = coalesce(customers.opt_in_at, excluded.opt_in_at)
    returning id into v_customer;
  end if;

  select id into v_shift from shifts where staff_id = p_cashier and closed_at is null;

  begin
    insert into sales (client_ref, status, cashier_id, shift_id, customer_id, subtotal, discount, total, note,
                       receipt_no, paid_at)
    values (p_client_ref, p_status, p_cashier, v_shift, v_customer, v_subtotal, v_discount, v_total,
            nullif(trim(p_note), ''),
            case when p_status = 'paid' then next_receipt_no() end,
            case when p_status = 'paid' then now() end)
    returning id into v_sale;
  exception when unique_violation then
    select id into v_existing from sales where client_ref = p_client_ref;
    if found then return v_existing; end if;
    raise;
  end;

  insert into sale_items (sale_id, variant_id, product_name, brand, size_label, qty, unit_price, unit_cost)
  select v_sale, v.id, p.name, p.brand, v.size_label, q.qty, v.price, v.cost
  from jsonb_to_recordset(v_req) as q(variant_id uuid, qty int)
  join product_variants v on v.id = q.variant_id
  join products p on p.id = v.product_id;

  if p_method = 'cash' then
    insert into payments (sale_id, method, amount, tendered, change_given, status, confirmed_at)
    values (v_sale, 'cash', v_total, p_tendered, p_tendered - v_total, 'success', now());
    perform apply_sale_stock(v_sale);
  else
    insert into payments (sale_id, method, amount, status) values (v_sale, 'momo', v_total, 'pending');
  end if;

  return v_sale;
end $$;

-- A MoMo payment is confirmed (by the cashier's screen polling Paystack, or by
-- Paystack's webhook — whichever comes first). Safe to call twice.
-- A "cancelled" sale is accepted too: if the customer did pay after the
-- cashier gave up, the money is real and the sale must exist.
-- Returns true only for the call that actually flipped the sale.
create or replace function confirm_payment(p_sale uuid, p_reference text, p_channel text default null)
returns boolean language plpgsql as $$
declare v_id uuid; v_was text;
begin
  select status into v_was from sales where id = p_sale for update;
  if not found then return false; end if;
  if v_was not in ('pending_payment', 'cancelled') then return false; end if;

  update sales set status = 'paid', paid_at = now(), receipt_no = coalesce(receipt_no, next_receipt_no())
  where id = p_sale returning id into v_id;

  update payments set status = 'success', confirmed_at = now(), provider_channel = p_channel, failure_reason = null
  where sale_id = p_sale and reference = p_reference;

  perform apply_sale_stock(p_sale);
  if v_was = 'cancelled' then
    perform audit(null, 'payment.late_confirm', 'sale', p_sale::text, jsonb_build_object('reference', p_reference));
  end if;
  return true;
end $$;

-- The MoMo payment did not happen (declined, timed out, cancelled by the cashier).
-- The sale is kept as 'cancelled' for the record; it never took stock or got a receipt number.
create or replace function discard_pending(p_sale uuid, p_actor uuid, p_reason text)
returns boolean language plpgsql as $$
declare v_id uuid;
begin
  update sales set status = 'cancelled' where id = p_sale and status = 'pending_payment' returning id into v_id;
  if v_id is null then return false; end if;
  update payments set status = 'failed', failure_reason = left(p_reason, 200)
  where sale_id = p_sale and status = 'pending';
  return true;
end $$;

-- Void a paid sale: the bottles go back on the shelf. p_actor is who asked,
-- p_approver who approved (the same person when a manager/owner voids).
create or replace function void_sale(p_sale uuid, p_actor uuid, p_approver uuid, p_reason text)
returns void language plpgsql as $$
declare v_id uuid; v_total numeric;
begin
  update sales set status = 'voided', voided_at = now(), voided_by = p_approver, void_reason = left(trim(p_reason), 300)
  where id = p_sale and status = 'paid'
  returning id, total into v_id, v_total;
  if v_id is null then raise exception 'CANNOT_VOID'; end if;

  perform apply_sale_stock(p_sale, true);
  perform audit(p_approver, 'sale.void', 'sale', p_sale::text,
                jsonb_build_object('total', v_total, 'reason', p_reason, 'requested_by', p_actor));
end $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- CASH DRAWER SHIFTS
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function shift_cash_sales(p_shift uuid)
returns numeric language sql stable as $$
  select coalesce(sum(p.amount), 0)
  from payments p join sales s on s.id = p.sale_id
  where s.shift_id = p_shift and s.status = 'paid' and p.method = 'cash' and p.status = 'success'
$$;

create or replace function open_shift(p_staff uuid, p_float numeric)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  begin
    insert into shifts (staff_id, opening_float) values (p_staff, round(coalesce(p_float, 0), 2)) returning id into v_id;
  exception when unique_violation then
    raise exception 'SHIFT_ALREADY_OPEN';
  end;
  return v_id;
end $$;

create or replace function close_shift(p_shift uuid, p_staff uuid, p_counted numeric, p_note text)
returns shifts language plpgsql as $$
declare s shifts; v_expected numeric(12,2);
begin
  select * into s from shifts where id = p_shift and staff_id = p_staff and closed_at is null for update;
  if not found then raise exception 'NO_OPEN_SHIFT'; end if;
  v_expected := s.opening_float + shift_cash_sales(p_shift);
  update shifts set closed_at = now(), counted_cash = round(p_counted, 2), expected_cash = v_expected,
                    variance = round(p_counted, 2) - v_expected, note = nullif(trim(p_note), '')
  where id = p_shift returning * into s;
  perform audit(p_staff, 'shift.close', 'shift', p_shift::text,
                jsonb_build_object('expected', v_expected, 'counted', p_counted, 'variance', s.variance));
  return s;
end $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- REPORTS
-- ═══════════════════════════════════════════════════════════════════════════

-- Everything the dashboard needs for [p_from, p_to] (business dates), in one round trip.
-- Only paid sales count; voided ones are listed separately.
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

-- Bottles at or below their warning level (the low-stock list).
create or replace view low_stock with (security_invoker = true) as
  select v.id as variant_id, p.id as product_id, p.name as product_name, p.brand, v.size_label,
         v.on_hand, v.low_level, (v.on_hand <= 0) as is_out
  from product_variants v join products p on p.id = v.product_id
  where v.track_stock and v.is_active and p.is_active and v.on_hand <= v.low_level;
