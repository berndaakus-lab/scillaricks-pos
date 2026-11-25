-- ═══════════════════════════════════════════════════════════════════════════
-- Scillarick's Perfumery — POS database, part 4: product photos
-- Run AFTER 001–003. Safe to re-run.
--
-- • products.image_path   path of the photo inside the `product-images` bucket,
--                         e.g.  <product id>/<random>.webp  (a 360px copy sits next
--                         to it as <random>_t.webp). The website builds its URLs from
--                         this path, so nothing breaks if the project URL changes.
-- • Bucket `product-images` is PUBLIC FOR READING (product photos are public anyway)
--   but nobody can upload, replace or delete except our server (service role):
--   storage.objects has RLS on and this file adds no write policy.
-- ═══════════════════════════════════════════════════════════════════════════

alter table products add column if not exists image_path text;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('product-images', 'product-images', true, 2097152, array['image/webp'])
    on conflict (id) do update
      set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/webp'];
  end if;
end $$;
