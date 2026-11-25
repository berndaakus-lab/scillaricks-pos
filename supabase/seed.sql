-- Starter categories. Safe to re-run. Edit or add more in the app (Products → Add category).
-- Starter products are in seed_products.sql.

insert into categories (name, sort_order) values
  ('Women', 1), ('Men', 2), ('Unisex', 3), ('Body mists', 4), ('Oils & attars', 5), ('Gift sets', 6)
on conflict do nothing;
