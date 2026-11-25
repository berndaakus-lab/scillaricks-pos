-- Optional starter data. Safe to re-run. Edit or delete in the app afterwards.
-- Categories are real starting points for a perfume shop; the sample products are
-- placeholders so the till isn't empty on day one. Archive them in Products when
-- the real stock is entered.

insert into categories (name, sort_order) values
  ('Women', 1), ('Men', 2), ('Unisex', 3), ('Body mists', 4), ('Oils & attars', 5), ('Gift sets', 6)
on conflict do nothing;

with c as (select id, name from categories),
p as (
  insert into products (category_id, name, brand, gender, description)
  select c.id, v.name, v.brand, v.gender, 'Sample product'
  from (values
    ('Women',  'Sample Floral Eau de Parfum',  'Sample', 'women'),
    ('Men',    'Sample Woody Eau de Parfum',   'Sample', 'men'),
    ('Unisex', 'Sample Oud Eau de Parfum',     'Sample', 'unisex')
  ) as v(cat, name, brand, gender)
  join c on c.name = v.cat
  where not exists (select 1 from products where name = v.name)
  returning id, name
)
insert into product_variants (product_id, size_label, price, cost, low_level, sort_order)
select p.id, s.size_label, s.price, s.cost, 3, s.ord
from p
cross join (values ('30ml', 150, 80, 1), ('50ml', 220, 120, 2), ('100ml', 350, 190, 3)) as s(size_label, price, cost, ord);
