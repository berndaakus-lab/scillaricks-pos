-- ═══════════════════════════════════════════════════════════════════════════
-- WIPE SHOP DATA  (keeps staff logins)
--
-- !! DESTRUCTIVE. Run it in the Supabase SQL Editor when you want a clean start,
-- !! for example after testing and before the shop goes live. It cannot be undone.
-- !! Once real sales exist, do NOT run it.
--
-- DELETED
--   sales, sale items, payments, receipt numbers (the next receipt is -001 again)
--   cash drawer shifts
--   customers, and with them all debts and debt payments
--   stock history (stock_movements) and goods received (purchases), suppliers
--   products and their sizes (so every size goes, with its stock)
--   login attempt log
--
-- KEPT
--   staff           your owner/manager/cashier logins and their PINs
--   settings        shop name, address, receipt footer, lock time
--   categories      Women, Men, Unisex, …  (delete the lines marked OPTIONAL to clear them too)
--   audit_log       the permanent security record is append-only on purpose
--
-- AFTER RUNNING
--   • Product photos stay in Storage. Empty them in the dashboard:
--     Storage → product-images → select all → Delete.
--     (Do not delete them with SQL: the files would stay behind.)
--   • Then run supabase/seed_products.sql if you want the starter products back.
-- ═══════════════════════════════════════════════════════════════════════════

begin;

-- Sales side. Children first only for readability: CASCADE would handle it.
truncate table payments, sale_items, sales, receipt_counters, shifts restart identity cascade;
truncate table customers restart identity cascade;

-- Stock side
truncate table stock_movements, purchase_lines, purchases, suppliers restart identity cascade;

-- Catalogue
truncate table product_variants, products restart identity cascade;
-- OPTIONAL: also clear categories
-- truncate table categories restart identity cascade;

-- Throttling log (does not affect anyone's account)
truncate table login_attempts restart identity;

-- Make sure staff logins were really left alone, and any lock cleared so nobody is stuck.
update staff set failed_attempts = 0, locked_until = null;

commit;

-- What is left (staff must still be listed, everything else 0):
select 'staff (kept)'  as table_name, count(*) as rows from staff
union all select 'settings (kept)',   count(*) from settings
union all select 'categories (kept)', count(*) from categories
union all select 'audit_log (kept)',  count(*) from audit_log
union all select 'products',          count(*) from products
union all select 'product_variants',  count(*) from product_variants
union all select 'sales',             count(*) from sales
union all select 'stock_movements',   count(*) from stock_movements
union all select 'customers',         count(*) from customers
union all select 'suppliers',         count(*) from suppliers;
