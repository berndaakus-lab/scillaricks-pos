-- ═══════════════════════════════════════════════════════════════════════════
-- STARTER PRODUCTS for Scillarick's Perfumery
-- Run in the Supabase SQL Editor (after migrations 001–004). Safe to re-run: a product
-- whose name already exists is skipped, so nothing doubles up.
--
-- Each product gets ONE size, an opening stock of 5 recorded in the stock history
-- (so it shows under Stock → History), and the ones marked `true` below are then
-- counted down to 0 so they appear as SOLD OUT on the till.
--
-- !! PRICES, COSTS AND SIZES BELOW ARE PLACEHOLDERS. You did not give prices, so they are
-- !! all the same on purpose. Fix them in the app (Products → open a product) before selling:
-- !! perfumes 100ml at GH₵250 (cost 140), the oil 12ml at GH₵80 (cost 40).
-- !! Names are exactly as you typed them; rename any in Products.
-- !! Categories/gender are left empty (I did not want to guess); set them in Products.
--
-- To change which ones are sold out, flip true/false in the last column.
-- ═══════════════════════════════════════════════════════════════════════════

insert into categories (name, sort_order) values ('Oils & attars', 5) on conflict do nothing;

do $$
declare
  r      record;
  v_prod uuid;
  v_var  uuid;
begin
  for r in
    select * from (values
      -- name                     size     price  cost  category          sold out
      ('Hawas Ice',               '100ml', 250.00, 140.00, null::text,       false),
      ('Rayhann Lion',            '100ml', 250.00, 140.00, null,             false),
      ('Khramrah Mira',           '100ml', 250.00, 140.00, null,             false),
      ('Summer Reef Yellow',      '100ml', 250.00, 140.00, null,             false),
      ('Yum Yum',                 '100ml', 250.00, 140.00, null,             true ),
      ('Vanilla Voyage',          '100ml', 250.00, 140.00, null,             false),
      ('Crystaliaprimaso',        '100ml', 250.00, 140.00, null,             false),
      ('Sugar Mallow',            '100ml', 250.00, 140.00, null,             false),
      ('Coral',                   '100ml', 250.00, 140.00, null,             true ),
      ('Vintage Radio',           '100ml', 250.00, 140.00, null,             true ),
      ('Rawdah Oil',              '12ml',   80.00,  40.00, 'Oils & attars',  false),
      ('Afnan Supremacy',         '100ml', 250.00, 140.00, null,             false)
    ) as t(name, size_label, price, cost, category, sold_out)
  loop
    continue when exists (select 1 from products where lower(name) = lower(r.name));

    insert into products (name, category_id, slug)
    values (
      r.name,
      (select id from categories where lower(name) = lower(r.category)),
      trim(both '-' from regexp_replace(lower(r.name), '[^a-z0-9]+', '-', 'g'))   -- web address for the future site
    )
    returning id into v_prod;

    insert into product_variants (product_id, size_label, price, cost, low_level, sort_order)
    values (v_prod, r.size_label, r.price, r.cost, 2, 1)
    returning id into v_var;

    perform adjust_stock(v_var, null, 'count', null, 5, 'Opening stock (seed data)');
    if r.sold_out then
      perform adjust_stock(v_var, null, 'count', null, 0, 'Sold out (seed data)');
    end if;
  end loop;
end $$;

-- Check: 12 products, 9 with 5 in stock and 3 sold out.
select p.name, v.size_label, v.price, v.on_hand,
       case when v.on_hand = 0 then 'SOLD OUT' else 'in stock' end as state
from products p join product_variants v on v.product_id = p.id
order by p.name;
