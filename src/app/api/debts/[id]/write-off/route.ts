import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { json } from '@/lib/errors'
import { rpc } from '@/lib/supabase-admin'
import { uuid } from '@/lib/sales'

// Giving up on a debt is the owner's call only.
export const POST = route('settings', async ({ req, user, params }) => {
  const id = uuid.parse(params.id)
  const { reason } = await readJson(req, z.object({ reason: z.string().trim().min(3, 'Say why.').max(200) }))
  await rpc('write_off_debt', { p_debt: id, p_actor: user.id, p_reason: reason })
  return json({ ok: true })
})
