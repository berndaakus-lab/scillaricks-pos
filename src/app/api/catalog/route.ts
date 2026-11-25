import { route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, must } from '@/lib/supabase-admin'
import { imageUrl } from '@/lib/images'
import type { CatalogProduct, CatalogVariant, Category } from '@/lib/types'

// What the till sells: active products with their active sizes and live stock.
// Cost is never included.
export const GET = route('sell', async () => {
  const [products, categories] = await Promise.all([
    db().from('products')
      .select('id, name, brand, gender, category_id, image_path, variants:product_variants(id, size_label, price, on_hand, low_level, track_stock, barcode, sku, is_active, sort_order)')
      .eq('is_active', true)
      .order('name')
      .limit(2000),
    db().from('categories').select('id, name').eq('is_active', true).order('sort_order').order('name'),
  ])

  type Raw = Omit<CatalogProduct, 'variants' | 'image'> & { image_path: string | null; variants: (CatalogVariant & { is_active: boolean; sort_order: number })[] }
  const list = (must(products) as Raw[])
    .map(({ image_path, ...p }) => ({
      ...p,
      image: imageUrl(image_path, true),
      variants: p.variants
        .filter(v => v.is_active)
        .sort((a, b) => a.sort_order - b.sort_order || a.price - b.price)
        .map(({ is_active: _a, sort_order: _s, ...v }) => v),
    }))
    .filter(p => p.variants.length > 0)

  return json({ products: list as CatalogProduct[], categories: must(categories) as Category[] })
})
