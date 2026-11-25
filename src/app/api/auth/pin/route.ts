import { z } from 'zod'
import { clientIp, readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { db, must, rpc } from '@/lib/supabase-admin'
import { createSession } from '@/lib/session'

const body = z.object({
  current: z.string().regex(/^\d{4,8}$/),
  next: z.string().regex(/^\d{4,8}$/, 'The new PIN must be 4–8 digits.'),
})

// Change your own PIN. Needs the current PIN (so a tablet left unlocked can't be
// used to take over the login). All other sessions of this person end.
export const POST = route(null, async ({ req, user }) => {
  const { current, next } = await readJson(req, body)

  const check = await rpc<{ status: string }[]>('verify_pin', { p_username: user.username, p_pin: current, p_ip: clientIp(req) })
  if (check?.[0]?.status !== 'ok') throw new ApiError(403, 'Your current PIN is wrong.', 'INVALID')

  await rpc('set_staff_pin', { p_staff: user.id, p_pin: next, p_actor: user.id })
  const fresh = must(await db().from('staff').select('id, session_version').eq('id', user.id).single())
  await createSession(fresh)
  return json({ ok: true })
})
