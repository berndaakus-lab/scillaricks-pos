import { z } from 'zod'
import { ApiError, json } from '@/lib/errors'
import { readJson, route } from '@/lib/api'
import { rpc } from '@/lib/supabase-admin'
import { uuid } from '@/lib/sales'

const body = z.object({
  supplier_id: uuid.nullish().transform(v => v ?? null),
  reference: z.string().trim().max(60).nullish().transform(v => v || null),
  note: z.string().trim().max(200).nullish().transform(v => v || null),
  lines: z.array(z.object({
    variant_id: uuid,
    qty: z.number().int().min(1).max(100_000),
    unit_cost: z.number().min(0).max(1_000_000),
  })).min(1, 'Add at least one item.').max(200),
})

// Goods received: stock goes up and each size's average cost is updated.
export const POST = route('inventory', async ({ req, user }) => {
  const b = await readJson(req, body)
  if (new Set(b.lines.map(l => l.variant_id)).size !== b.lines.length) {
    throw new ApiError(400, 'The same size appears twice. Combine the quantities.')
  }
  const id = await rpc<string>('receive_stock', {
    p_staff: user.id, p_supplier: b.supplier_id, p_reference: b.reference, p_note: b.note, p_lines: b.lines,
  })
  return json({ purchase_id: id }, 201)
})
