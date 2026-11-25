import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { clientIp, guardOrigin, readJson } from '@/lib/api'
import { errorResponse, json } from '@/lib/errors'
import { rpc } from '@/lib/supabase-admin'
import { createSession } from '@/lib/session'

const body = z.object({
  username: z.string().trim().min(3).max(30),
  pin: z.string().regex(/^\d{4,8}$/, 'Enter your PIN (4–8 digits).'),
})

type Row = { staff_id: string | null; name: string | null; role: string | null; session_version: number | null; status: string }

export async function POST(req: NextRequest) {
  try {
    guardOrigin(req)
    const { username, pin } = await readJson(req, body)
    const rows = await rpc<Row[]>('verify_pin', { p_username: username, p_pin: pin, p_ip: clientIp(req) })
    const row = rows?.[0]

    if (row?.status === 'throttled') return json({ message: 'Too many attempts from this device. Wait 10 minutes.', code: 'THROTTLED' }, 429)
    if (row?.status === 'locked')    return json({ message: 'Too many wrong PINs. This login is locked for 10 minutes.', code: 'LOCKED' }, 423)
    if (row?.status !== 'ok' || !row.staff_id) return json({ message: 'Wrong username or PIN.', code: 'INVALID' }, 401)

    await createSession({ id: row.staff_id, session_version: row.session_version ?? 1 })
    return json({ user: { id: row.staff_id, name: row.name, role: row.role, username: username.toLowerCase() } })
  } catch (err) {
    return errorResponse(err)
  }
}
