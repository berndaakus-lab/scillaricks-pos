import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { db, must, rpc } from '@/lib/supabase-admin'
import { uuid } from '@/lib/sales'

const patch = z.object({
  name: z.string().trim().min(1).max(80),
  role: z.enum(['owner', 'manager', 'cashier']),
  is_active: z.boolean(),
  pin: z.string().regex(/^\d{4,8}$/, 'PIN must be 4–8 digits.'),   // reset the PIN
  unlock: z.boolean(),
}).partial()

export const PATCH = route('staff', async ({ req, user, params }) => {
  const id = uuid.parse(params.id)
  const b = await readJson(req, patch)

  const target = must(await db().from('staff').select('id, role, is_active').eq('id', id).single()) as { id: string; role: string; is_active: boolean }
  const losesOwner = target.role === 'owner' && target.is_active && (b.is_active === false || (b.role && b.role !== 'owner'))
  if (id === user.id && (b.is_active === false || (b.role && b.role !== user.role))) {
    throw new ApiError(400, "You can't deactivate or change the role of your own login.")
  }
  if (losesOwner) {
    const { count } = await db().from('staff').select('id', { count: 'exact', head: true }).eq('role', 'owner').eq('is_active', true)
    if ((count ?? 0) <= 1) throw new ApiError(400, 'There must always be one active owner.')
  }

  // Promoting someone needs a fresh, longer PIN: their old cashier PIN may be only 4 digits.
  if (b.role && b.role !== 'cashier' && target.role === 'cashier' && !b.pin) {
    throw new ApiError(400, 'Set a new 6–8 digit PIN when making someone a manager or owner.')
  }

  const changes: Record<string, unknown> = {}
  if (b.name !== undefined) changes.name = b.name
  if (b.role !== undefined) changes.role = b.role
  if (b.is_active !== undefined) changes.is_active = b.is_active
  if (b.unlock) { changes.locked_until = null; changes.failed_attempts = 0 }

  if (Object.keys(changes).length) {
    // Changing role or access ends their open sessions at once.
    const endsSessions = b.role !== undefined || b.is_active !== undefined
    if (endsSessions) {
      const { data } = await db().from('staff').select('session_version').eq('id', id).single()
      changes.session_version = (data?.session_version ?? 1) + 1
    }
    must(await db().from('staff').update(changes).eq('id', id).select('id').single())
    await rpc('audit', { p_actor: user.id, p_action: 'staff.update', p_entity: 'staff', p_entity_id: id, p_meta: { role: b.role, is_active: b.is_active, unlock: b.unlock } })
  }
  if (b.pin) await rpc('set_staff_pin', { p_staff: id, p_pin: b.pin, p_actor: user.id })

  return json({ ok: true })
})
