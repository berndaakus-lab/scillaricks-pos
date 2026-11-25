import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { rpc } from '@/lib/supabase-admin'
import { checkCharge, paystackMessage, type Charge } from '@/lib/paystack'
import { toPesewas } from '@/lib/money'
import { loadSaleFor, toReceipt, uuid } from '@/lib/sales'
import type { SessionUser } from '@/lib/session'

// Mobile Money approvals can take a minute. Before this many seconds we treat a
// "failed" from Paystack as "still waiting" (networks sometimes report failed early);
// the cashier can always cancel by hand.
const MIN_APPROVAL_SECONDS = 120

const FAILED = { status: 'failed', message: "The payment didn't go through. Nothing was charged. Start again." }

async function settle(user: SessionUser, saleId: string, cancel: boolean) {
  const sale = await loadSaleFor(user, saleId)
  if (sale.status === 'paid') return { status: 'success', sale: await toReceipt(sale) }
  if (sale.status !== 'pending_payment') return FAILED

  const payment = sale.payments.find(p => p.method === 'momo' && p.status === 'pending')
  if (!payment?.reference) return { status: 'failed', message: 'The payment was never started.' }

  let charge: Charge | undefined
  try {
    charge = await checkCharge(payment.reference)
  } catch (err) {
    if (!cancel) return { status: 'pending', message: paystackMessage(err) }
  }

  if (charge?.status === 'success') {
    if (charge.amount !== toPesewas(sale.total)) {
      await rpc('audit', {
        p_actor: user.id, p_action: 'payment.amount_mismatch', p_entity: 'sale', p_entity_id: sale.id,
        p_meta: { reference: payment.reference, paid: charge.amount, expected: toPesewas(sale.total) },
      })
      throw new ApiError(409, 'The amount paid does not match the sale. Check Paystack before handing over anything.', 'AMOUNT_MISMATCH')
    }
    await rpc('confirm_payment', { p_sale: sale.id, p_reference: payment.reference, p_channel: charge.channel ?? 'mobile_money' })
    return { status: 'success', sale: await toReceipt((await loadSaleFor(user, sale.id))) }
  }

  const waited = (Date.now() - new Date(payment.created_at).getTime()) / 1000
  if (charge?.status === 'failed' && !cancel && waited < MIN_APPROVAL_SECONDS) {
    return { status: 'pending', message: 'Waiting for the customer to approve…' }
  }

  if (charge?.status === 'failed' || cancel) {
    const reason = cancel ? 'cancelled by cashier' : (charge?.gateway_response ?? 'not approved by customer')
    await rpc('discard_pending', { p_sale: sale.id, p_actor: user.id, p_reason: reason })
    return {
      status: 'failed',
      message: cancel
        ? 'Payment cancelled. If the customer approves late, the sale will still be recorded and appear in Sales.'
        : `${charge?.gateway_response ?? 'The customer did not approve.'} Nothing was charged.`,
    }
  }

  return {
    status: 'pending',
    requires_otp: charge?.status === 'send_otp',
    message: charge?.display_text ?? 'Waiting for the customer to approve…',
  }
}

// Poll while the customer approves on their phone.
export const GET = route('sell', async ({ req, user }) => {
  const saleId = uuid.parse(new URL(req.url).searchParams.get('sale_id'))
  return json(await settle(user, saleId, false))
})

// The cashier gives up: one final check with Paystack, then the sale is closed as cancelled.
export const POST = route('sell', async ({ req, user }) => {
  const { sale_id } = await readJson(req, z.object({ sale_id: uuid }))
  return json(await settle(user, sale_id, true))
})
