-- ═══════════════════════════════════════════════════════════════════════════
-- Scillarick's Perfumery — POS database, part 7: sales entered late
-- Run AFTER 001–006. Safe to re-run. Only ADDS things.
--
-- The owner forgot to ring up yesterday's sales. A late sale is rung up as usual, then
-- dated to the day it really happened:
--  • sales.created_at / paid_at (and its payments) move to that day, so the sales list and
--    the reports show it on the right day. The receipt number is kept as issued (no gaps).
--  • sales.entered_at remembers when it was really keyed in; the receipt says "entered late".
--  • Stock is taken off now (when it is keyed in), which is when the count changes.
--  • Cash drawer: if the cashier's drawer was opened AFTER that moment, the sale is NOT
--    counted in it. Yesterday's drawer was already counted and closed; adding the cash to
--    today's drawer would make today look short.
--  • Credit (pay-later) sales cannot be dated back.
--  • Only a sale keyed in during the last hour can be moved, and only up to 14 days back.
-- ═══════════════════════════════════════════════════════════════════════════

alter table sales add column if not exists entered_at   timestamptz;   -- when a late sale was really keyed in
alter table sales add column if not exists backdated_by uuid references staff(id) on delete set null;

-- Called first by the API, before anything is created, so a bad date never leaves a sale behind.
create or replace function check_sale_date(p_when timestamptz)
returns void language plpgsql stable set search_path = public as $$
begin
  if p_when is null
     or business_date(p_when) >= business_date()
     or business_date(p_when) < business_date() - 14 then
    raise exception 'INVALID_SALE_DATE';
  end if;
end $$;

-- Safe to call twice with the same date (a retry after a dropped connection).
create or replace function backdate_sale(p_sale uuid, p_when timestamptz, p_actor uuid)
returns void language plpgsql set search_path = public as $$
declare s sales%rowtype;
begin
  perform check_sale_date(p_when);

  select * into s from sales where id = p_sale for update;
  if not found or s.status <> 'paid' then raise exception 'CANNOT_BACKDATE'; end if;

  if s.entered_at is not null then
    if s.paid_at = p_when then return; end if;
    raise exception 'CANNOT_BACKDATE';
  end if;
  if s.created_at < now() - interval '1 hour' then raise exception 'CANNOT_BACKDATE'; end if;
  if exists (select 1 from debts where sale_id = p_sale) then raise exception 'CANNOT_BACKDATE'; end if;

  update sales
  set entered_at   = s.created_at,
      backdated_by = p_actor,
      created_at   = p_when,
      paid_at      = p_when,
      shift_id     = case when exists (select 1 from shifts h where h.id = s.shift_id and h.opened_at <= p_when)
                          then s.shift_id end
  where id = p_sale;

  update payments set created_at = p_when, confirmed_at = p_when where sale_id = p_sale;

  perform audit(p_actor, 'sale.backdate', 'sale', p_sale::text,
                jsonb_build_object('sale_date', p_when, 'keyed_in_at', s.created_at, 'total', s.total,
                                   'receipt_no', s.receipt_no));
end $$;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
