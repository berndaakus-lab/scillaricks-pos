import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { db, must, rpc } from '@/lib/supabase-admin'
import { normalizePhone } from '@/lib/phone'
import type { DebtorRow } from '@/lib/types'

// Everyone who owes: late payers first, then the biggest amounts.
export const GET = route('sell', async () => {
  const rows = must(await db().from('debtors').select('*').limit(1000)) as DebtorRow[]
  const today = new Date().toISOString().slice(0, 10) // Ghana is UTC+0
  const late = (r: DebtorRow) => (r.oldest_due < today ? 1 : 0)
  rows.sort((a, b) => late(b) - late(a) || Number(b.owes) - Number(a.owes))
  return json({ debtors: rows })
})

const opening = z.object({
  phone: z.string().max(20),
  name: z.string().trim().min(1, "Enter the person's name.").max(80),
  amount: z.number().positive().max(1_000_000),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a pay-by date.'),
  note: z.string().trim().max(200).optional(),
})

// Money someone owed before the POS was in use.
export const POST = route('credit', async ({ req, user }) => {
  const b = await readJson(req, opening)
  const phone = normalizePhone(b.phone)
  if (!phone) throw new ApiError(400, 'Enter a valid 10-digit phone number.', 'INVALID_PHONE')
  await rpc('add_opening_debt', { p_actor: user.id, p_phone: phone, p_name: b.name, p_amount: b.amount, p_due: b.due_date, p_note: b.note ?? null })
  return json({ ok: true }, 201)
})
