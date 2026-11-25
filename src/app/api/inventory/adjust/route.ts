import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { json } from '@/lib/errors'
import { rpc } from '@/lib/supabase-admin'
import { uuid } from '@/lib/sales'

const body = z.discriminatedUnion('kind', [
  // "I counted the shelf and there are N": the system works out the difference.
  z.object({ kind: z.literal('count'), variant_id: uuid, counted: z.number().int().min(0).max(100_000), note: z.string().trim().max(200).optional() }),
  z.object({ kind: z.literal('damage'), variant_id: uuid, delta: z.number().int().min(1).max(100_000), note: z.string().trim().min(3, 'Say what happened.').max(200) }),
  z.object({ kind: z.literal('return'), variant_id: uuid, delta: z.number().int().min(1).max(100_000), note: z.string().trim().max(200).optional() }),
  z.object({ kind: z.literal('manual'), variant_id: uuid, delta: z.number().int().min(-100_000).max(100_000).refine(n => n !== 0, 'Enter a change.'), note: z.string().trim().min(3, 'Say why.').max(200) }),
])

export const POST = route('inventory', async ({ req, user }) => {
  const b = await readJson(req, body)
  const changed = await rpc<number>('adjust_stock', {
    p_variant: b.variant_id,
    p_staff: user.id,
    p_kind: b.kind,
    p_delta: 'delta' in b ? b.delta : null,
    p_counted: b.kind === 'count' ? b.counted : null,
    p_note: b.note ?? null,
  })
  return json({ changed })
})
