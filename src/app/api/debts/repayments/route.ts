import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { db, must, rpc } from '@/lib/supabase-admin'
import { chargeMomo, paystackMessage } from '@/lib/paystack'
import { normalizePhone } from '@/lib/phone'
import { uuid } from '@/lib/sales'

const body = z.object({
  client_ref: uuid,
  customer_id: uuid,
  amount: z.number().positive().max(1_000_000),
  method: z.enum(['cash', 'momo']),
  phone: z.string().max(20).optional(),   // the MoMo wallet to charge
})

// A debtor pays something. Cash counts at once; MoMo waits until Paystack confirms.
export const POST = route('sell', async ({ req, user }) => {
  const b = await readJson(req, body)
  const phone = b.method === 'momo' ? normalizePhone(b.phone) : null
  if (b.method === 'momo' && !phone) throw new ApiError(400, 'Enter a valid 10-digit MoMo number.', 'INVALID_PHONE')

  const id = await rpc<string>('create_repayment', {
    p_staff: user.id, p_client_ref: b.client_ref, p_customer: b.customer_id, p_amount: b.amount, p_method: b.method,
  })
  const row = must(await db().from('debt_repayments').select('id, amount, status, reference').eq('id', id).single()) as
    { id: string; amount: number; status: string; reference: string | null }

  if (b.method === 'cash' || row.status === 'success') return json({ id, status: 'success' }, 201)
  if (row.status !== 'pending') throw new ApiError(409, 'That payment already ended. Start it again.', 'ENDED')
  if (row.reference) return json({ id, status: 'pending' })

  const reference = `SCD-${id.slice(0, 8)}-${Date.now()}`
  await db().from('debt_repayments').update({ reference, momo_phone: phone }).eq('id', id)
  try {
    const charge = await chargeMomo({ phone: phone!, amount: row.amount, reference, metadata: { pos_repayment_id: id } })
    return json({
      id, status: 'pending', requires_otp: charge.status === 'send_otp',
      message: charge.display_text ?? 'Prompt sent. Ask the customer to approve it on their phone.',
    })
  } catch (err) {
    await rpc('fail_repayment', { p_repayment: id, p_reason: `charge failed: ${paystackMessage(err)}` })
    if (err instanceof ApiError) throw err
    throw new ApiError(502, paystackMessage(err), 'PAYSTACK')
  }
})
