import { route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, must } from '@/lib/supabase-admin'
import type { LowStockRow } from '@/lib/types'

// Sizes at or below their warning level, emptiest first (the low-stock list, as in UG's Kitchen).
export const GET = route('sell', async () => {
  const rows = must(await db().from('low_stock').select('*').order('on_hand').order('product_name').limit(200)) as LowStockRow[]
  return json({ low: rows })
})
