import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, must, rpc } from '@/lib/supabase-admin'
import { can } from '@/lib/permissions'
import { uuid } from '@/lib/sales'
import { variantFields } from '@/lib/schemas'

const patch = z.object({
  name: z.string().trim().min(1).max(120),
  brand: z.string().trim().max(80).nullable().transform(v => v || null),
  gender: z.enum(['women', 'men', 'unisex']).nullable(),
  category_id: uuid.nullable(),
  description: z.string().trim().max(1000).nullable().transform(v => v || null),
  is_active: z.boolean(),
  publish_online: z.boolean(),
}).partial()

// Edit a product's details, or archive it (is_active=false). Products are never deleted:
// old sales keep pointing at them.
export const PATCH = route('products', async ({ req, user, params }) => {
  const id = uuid.parse(params.id)
  const b = await readJson(req, patch)
  must(await db().from('products').update({ ...b, updated_at: new Date().toISOString() }).eq('id', id).select('id').single())
  if (b.is_active !== undefined) {
    await rpc('audit', { p_actor: user.id, p_action: b.is_active ? 'product.restore' : 'product.archive', p_entity: 'product', p_entity_id: id, p_meta: {} })
  }
  return json({ ok: true })
})

const newSize = z.object({
  ...variantFields,
  cost: z.number().min(0).max(1_000_000).default(0),
  opening_stock: z.number().int().min(0).max(100_000).default(0),
})

// Add another size to an existing product.
export const POST = route('products', async ({ req, user, params }) => {
  const id = uuid.parse(params.id)
  const v = await readJson(req, newSize)
  const row = must(await db().from('product_variants').insert({
    product_id: id, size_label: v.size_label, price: v.price, cost: can(user, 'profit') ? v.cost : 0,
    low_level: v.low_level, barcode: v.barcode, sku: v.sku, sort_order: 99,
  }).select('id').single()) as { id: string }
  if (v.opening_stock > 0) {
    await rpc('adjust_stock', { p_variant: row.id, p_staff: user.id, p_kind: 'count', p_delta: null, p_counted: v.opening_stock, p_note: 'Opening stock' })
  }
  return json({ id: row.id }, 201)
})
