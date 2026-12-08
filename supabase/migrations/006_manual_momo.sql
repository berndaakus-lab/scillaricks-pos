-- ═══════════════════════════════════════════════════════════════════════════
-- Scillarick's Perfumery — POS database, part 6: Mobile Money to the shop's own number
-- Run AFTER 001–005. Safe to re-run. Only ADDS things / widens rules.
--
-- The till shows the shop's MoMo number. The customer sends the money, and the cashier
-- types the transaction ID from the MoMo message. No payment company in between.
--  • A transaction ID counts once, across sales and debt payments.
--  • The app records what staff enter; it does not check the money arrived.
--    Compare with the MoMo messages / statement.
-- ═══════════════════════════════════════════════════════════════════════════

alter table settings add column if not exists momo_network     text check (momo_network in ('MTN', 'Telecel', 'AT'));
alter table settings add column if not exists momo_number      text check (momo_number ~ '^0[0-9]{9}$');
alter table settings add column if not exists momo_name        text;   -- the registered name the customer sees
alter table settings add column if not exists momo_merchant_id text;

-- IDs are compared without spaces or letter case.
create or replace function tidy_momo_ref(p_ref text)
returns text language sql immutable as $$
  select upper(regexp_replace(coalesce(p_ref, ''), '\s', '', 'g'))
$$;

create or replace function momo_reference_used(p_ref text)
returns boolean language sql stable as $$
  select exists (select 1 from payments where reference = tidy_momo_ref(p_ref))
      or exists (select 1 from debt_repayments where reference = tidy_momo_ref(p_ref))
$$;

-- Checks the ID and holds a lock on it until the transaction ends, so two tills can't both use it.
create or replace function claim_momo_ref(p_ref text)
returns text language plpgsql set search_path = public as $$
declare v_ref text := tidy_momo_ref(p_ref);
begin
  if v_ref !~ '^[A-Z0-9.-]{6,40}$' then raise exception 'MOMO_REFERENCE'; end if;
  perform pg_advisory_xact_lock(hashtext('momo:' || v_ref));
  if momo_reference_used(v_ref) then raise exception 'REFERENCE_USED'; end if;
  return v_ref;
end $$;

create or replace function create_momo_sale(
  p_cashier uuid, p_client_ref uuid, p_items jsonb, p_discount numeric,
  p_phone text, p_name text, p_opt_in boolean, p_reference text, p_note text default null
) returns uuid language plpgsql set search_path = public as $$
declare v_sale uuid; v_ref text;
begin
  select id into v_sale from sales where client_ref = p_client_ref;
  if found then return v_sale; end if;

  v_ref  := claim_momo_ref(p_reference);
  -- create_sale checks the cart, prices and stock; it is completed here in the same transaction.
  v_sale := create_sale(p_cashier, p_client_ref, p_items, p_discount, p_phone, p_name, p_opt_in,
                        'momo', null, 'pending_payment', p_note);
  update sales set status = 'paid', paid_at = now(), receipt_no = next_receipt_no()
  where id = v_sale and status = 'pending_payment';
  if not found then return v_sale; end if;
  update payments set status = 'success', reference = v_ref, provider_channel = 'manual', confirmed_at = now()
  where sale_id = v_sale;
  perform apply_sale_stock(v_sale);
  return v_sale;
end $$;

create or replace function record_momo_repayment(p_staff uuid, p_client_ref uuid, p_customer uuid, p_amount numeric, p_reference text)
returns uuid language plpgsql set search_path = public as $$
declare v_id uuid; v_ref text;
begin
  select id into v_id from debt_repayments where client_ref = p_client_ref;
  if found then return v_id; end if;

  v_ref := claim_momo_ref(p_reference);
  v_id  := create_repayment(p_staff, p_client_ref, p_customer, p_amount, 'momo');
  update debt_repayments set reference = v_ref where id = v_id;
  perform confirm_repayment(v_id);
  return v_id;
end $$;

-- A MoMo payment typed by hand can be undone like a cash one (it may have been a mistake).
-- Its transaction ID is released so it can be entered again correctly.
create or replace function reverse_repayment(p_repayment uuid, p_actor uuid, p_reason text)
returns void language plpgsql set search_path = public as $$
declare r debt_repayments; a record;
begin
  select * into r from debt_repayments where id = p_repayment for update;
  if not found or r.status <> 'success' or (r.method = 'momo' and coalesce(r.reference, '') like 'SCD-%') then
    raise exception 'CANNOT_REVERSE';
  end if;
  for a in select debt_id, amount from debt_allocations where repayment_id = p_repayment loop
    update debts set paid_amount = paid_amount - a.amount,
                     status    = case when status = 'settled' then 'open' else status end,
                     closed_at = case when status = 'settled' then null else closed_at end
    where id = a.debt_id;
  end loop;
  delete from debt_allocations where repayment_id = p_repayment;
  update debt_repayments
  set status = 'reversed', reversed_at = now(), reversed_by = p_actor, reverse_reason = left(trim(p_reason), 200),
      reference = case when reference is not null then reference || '~undone~' || left(id::text, 8) end
  where id = p_repayment;
  perform audit(p_actor, 'debt.repayment_reverse', 'repayment', p_repayment::text,
                jsonb_build_object('amount', r.amount, 'method', r.method, 'reference', r.reference, 'reason', p_reason));
end $$;

-- Voiding releases a hand-typed transaction ID, so the sale can be rung up again with it.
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

  update payments set reference = reference || '~void~' || left(p_sale::text, 8)
  where sale_id = p_sale and provider_channel = 'manual' and reference is not null;

  perform apply_sale_stock(p_sale, true);
  perform audit(p_approver, 'sale.void', 'sale', p_sale::text,
                jsonb_build_object('total', v_total, 'reason', p_reason, 'requested_by', p_actor));
end $$;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
