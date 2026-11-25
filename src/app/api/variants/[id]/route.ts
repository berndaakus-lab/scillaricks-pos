import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, must, rpc } from '@/lib/supabase-admin'
import { can } from '@/lib/permissions'
import { uuid } from '@/lib/sales'
import { variantFields } from '@/lib/schemas'

const patch = z.object({
  ...variantFields,
  cost: z.number().min(0).max(1_000_000),
  track_stock: z.boolean(),
  is_active: z.boolean(),
}).partial()

// Edit one size: price, warning level, barcode, archive. Price and cost changes are written to the audit log.
export const PATCH = route('products', async ({ req, user, params }) => {
  const id = uuid.parse(params.id)
  const b = await readJson(req, patch)
  if (!can(user, 'profit')) delete b.cost // only the owner changes costs here (managers set cost by receiving stock)

  const before = must(await db().from('product_variants').select('price, cost, is_active').eq('id', id).single()) as { price: number; cost: number; is_active: boolean }
  must(await db().from('product_variants').update({ ...b, updated_at: new Date().toISOString() }).eq('id', id).select('id').single())

  if ((b.price !== undefined && b.price !== before.price) || (b.cost !== undefined && b.cost !== before.cost)) {
    await rpc('audit', {
      p_actor: user.id, p_action: 'price.change', p_entity: 'variant', p_entity_id: id,
      p_meta: { price: [before.price, b.price ?? before.price], cost: [before.cost, b.cost ?? before.cost] },
    })
  }
  return json({ ok: true })
})
