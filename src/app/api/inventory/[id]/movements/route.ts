import { route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, must } from '@/lib/supabase-admin'
import { uuid } from '@/lib/sales'
import type { Movement } from '@/lib/types'

export const GET = route('inventory', async ({ params }) => {
  const id = uuid.parse(params.id)
  const rows = must(await db().from('stock_movements')
    .select('id, qty, kind, balance_after, note, at, staff:staff!staff_id(name)')
    .eq('variant_id', id).order('at', { ascending: false }).limit(60)) as unknown as Movement[]
  return json({ movements: rows })
})
