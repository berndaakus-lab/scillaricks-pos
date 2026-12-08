import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { db, rpc } from '@/lib/supabase-admin'
import { chargeMomo, paystackMessage } from '@/lib/paystack'
import { normalizePhone } from '@/lib/phone'
import { assertCanDiscount, cartSchema, customerArgs, customerSchema, loadSale, uuid } from '@/lib/sales'

const body = z.object({
  client_ref: uuid,
  items: cartSchema,
  discount: z.number().min(0).max(10_000_000).default(0),
  phone: z.string().max(20),                    // the MoMo wallet to charge
  customer: customerSchema,
  note: z.string().trim().max(200).optional(),
})

// Start a MoMo payment. The sale is created as pending_payment (no stock taken, no receipt number)
// and a prompt is sent to the customer's phone. The till then polls /verify.
export const POST = route('sell', async ({ req, user }) => {
  const b = await readJson(req, body)
  assertCanDiscount(user, b.discount)
  const phone = normalizePhone(b.phone)
  if (!phone) throw new ApiError(400, 'Enter a valid 10-digit MoMo number.', 'INVALID_PHONE')
  const c = customerArgs(b.customer, phone)

  const saleId = await rpc<string>('create_sale', {
    p_cashier: user.id, p_client_ref: b.client_ref, p_items: b.items, p_discount: b.discount,
    p_customer_phone: c.phone, p_customer_name: c.name, p_opt_in: c.opt_in,
    p_method: 'momo', p_tendered: null, p_status: 'pending_payment', p_note: b.note ?? null,
  })
  const sale = await loadSale(saleId)
  if (!sale) throw new ApiError(500, 'Could not start the payment.')

  // A retry of a request that already went through.
  if (sale.status === 'paid') return json({ sale_id: sale.id, status: 'success' })
  if (sale.status !== 'pending_payment') throw new ApiError(409, 'That payment already ended. Start it again.', 'ENDED')
  const payment = sale.payments.find(p => p.status === 'pending')
  if (!payment) throw new ApiError(409, 'That payment already ended. Start it again.', 'ENDED')
  if (payment.reference) return json({ sale_id: sale.id, reference: payment.reference, status: 'pending' })

  const reference = `SCP-${sale.id.slice(0, 8)}-${Date.now()}`
  await db().from('payments').update({ reference, momo_phone: phone }).eq('id', payment.id)

  try {
    const charge = await chargeMomo({ phone, amount: sale.total, reference, metadata: { pos_sale_id: sale.id } })
    return json({
      sale_id: sale.id,
      reference,
      status: 'pending',
      requires_otp: charge.status === 'send_otp',
      message: charge.display_text ?? 'Prompt sent. Ask the customer to approve it on their phone.',
    })
  } catch (err) {
    // The prompt never went out: nothing to wait for.
    await rpc('discard_pending', { p_sale: sale.id, p_actor: user.id, p_reason: `charge failed: ${paystackMessage(err)}` })
    if (err instanceof ApiError) throw err
    throw new ApiError(502, paystackMessage(err), 'PAYSTACK')
  }
})
