import { route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, must } from '@/lib/supabase-admin'
import { can } from '@/lib/permissions'
import type { InventoryRow } from '@/lib/types'

// Every active size with its stock. Low/out filtering happens on the screen.
export const GET = route('inventory', async ({ user }) => {
  const rows = must(await db().from('product_variants')
    .select('id, size_label, sku, barcode, price, cost, on_hand, low_level, track_stock, product:products!inner(id, name, brand, category_id, is_active)')
    .eq('is_active', true).eq('product.is_active', true)
    .limit(5000)) as unknown as InventoryRow[]

  const showCost = can(user, 'profit')
  const variants = rows
    .map(v => ({ ...v, cost: showCost ? v.cost : null }))
    .sort((a, b) => a.product.name.localeCompare(b.product.name) || a.price - b.price)
  return json({ variants })
})
