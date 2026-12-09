import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { json } from '@/lib/errors'
import { rpc } from '@/lib/supabase-admin'
import { uuid } from '@/lib/sales'

const shared = { client_ref: uuid, customer_id: uuid, amount: z.number().positive().max(1_000_000) }

const body = z.discriminatedUnion('method', [
  z.object({ ...shared, method: z.literal('cash') }),
  // sent to the shop's own number: the transaction ID from the MoMo message
  z.object({ ...shared, method: z.literal('momo'), reference: z.string().trim().min(1, 'Enter the transaction ID from the MoMo message.').max(60) }),
])

// A debtor pays something.
export const POST = route('sell', async ({ req, user }) => {
  const b = await readJson(req, body)
  const id = b.method === 'cash'
    ? await rpc<string>('create_repayment', { p_staff: user.id, p_client_ref: b.client_ref, p_customer: b.customer_id, p_amount: b.amount, p_method: 'cash' })
    : await rpc<string>('record_momo_repayment', { p_staff: user.id, p_client_ref: b.client_ref, p_customer: b.customer_id, p_amount: b.amount, p_reference: b.reference })
  return json({ id }, 201)
})
