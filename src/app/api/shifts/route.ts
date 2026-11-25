import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, rpc } from '@/lib/supabase-admin'
import type { ShiftState } from '@/lib/types'

async function state(userId: string): Promise<ShiftState> {
  const { data: open } = await db().from('shifts')
    .select('id, opened_at, opening_float').eq('staff_id', userId).is('closed_at', null).maybeSingle()
  const { data: last } = await db().from('shifts')
    .select('closed_at, counted_cash, expected_cash, variance').eq('staff_id', userId)
    .not('closed_at', 'is', null).order('closed_at', { ascending: false }).limit(1).maybeSingle()

  let cash = 0
  if (open) cash = Number(await rpc<number>('shift_cash_sales', { p_shift: open.id }))
  return {
    shift: open ? { id: open.id, opened_at: open.opened_at, opening_float: Number(open.opening_float) } : null,
    cash_sales: cash,
    expected_cash: open ? Number(open.opening_float) + cash : 0,
    last_closed: last ? {
      closed_at: last.closed_at, counted_cash: Number(last.counted_cash),
      expected_cash: Number(last.expected_cash), variance: Number(last.variance),
    } : null,
  }
}

// Your own cash drawer.
export const GET = route('sell', async ({ user }) => json(await state(user.id)))

export const POST = route('sell', async ({ req, user }) => {
  const b = await readJson(req, z.discriminatedUnion('action', [
    z.object({ action: z.literal('open'), opening_float: z.number().min(0).max(1_000_000) }),
    z.object({ action: z.literal('close'), counted_cash: z.number().min(0).max(10_000_000), note: z.string().trim().max(200).optional() }),
  ]))

  if (b.action === 'open') {
    await rpc('open_shift', { p_staff: user.id, p_float: b.opening_float })
  } else {
    const current = await state(user.id)
    await rpc('close_shift', { p_shift: current.shift?.id ?? null, p_staff: user.id, p_counted: b.counted_cash, p_note: b.note ?? null })
  }
  return json(await state(user.id))
})
