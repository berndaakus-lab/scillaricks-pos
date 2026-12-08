import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { json } from '@/lib/errors'
import { rpc } from '@/lib/supabase-admin'
import { uuid } from '@/lib/sales'

// Undo a cash payment typed by mistake (owner / manager). The debt goes back up.
export const POST = route('credit', async ({ req, user, params }) => {
  const id = uuid.parse(params.id)
  const { reason } = await readJson(req, z.object({ reason: z.string().trim().min(3, 'Say why.').max(200) }))
  await rpc('reverse_repayment', { p_repayment: id, p_actor: user.id, p_reason: reason })
  return json({ ok: true })
})
