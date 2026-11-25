import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, must, rpc } from '@/lib/supabase-admin'
import type { StaffRow } from '@/lib/types'

export const GET = route('staff', async () =>
  json({ staff: must(await db().from('staff')
    .select('id, name, username, role, is_active, locked_until, last_login_at').order('created_at')) as StaffRow[] }))

const body = z.object({
  name: z.string().trim().min(1).max(80),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, 'Username: 3–30 letters, numbers, dot, dash or underscore.'),
  role: z.enum(['owner', 'manager', 'cashier']),
  pin: z.string().regex(/^\d{4,8}$/, 'PIN must be 4–8 digits.'),
})

export const POST = route('staff', async ({ req, user }) => {
  const b = await readJson(req, body)
  const id = await rpc<string>('create_staff', { p_name: b.name, p_username: b.username, p_pin: b.pin, p_role: b.role, p_actor: user.id })
  return json({ id }, 201)
})
