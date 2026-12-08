import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { rpc } from '@/lib/supabase-admin'
import { checkCharge, paystackMessage, type Charge } from '@/lib/paystack'
import { toPesewas } from '@/lib/money'
import { uuid } from '@/lib/sales'
import { loadRepaymentFor } from '@/lib/repayments'
import type { SessionUser } from '@/lib/session'

const MIN_APPROVAL_SECONDS = 120 // same patience as for sales

async function settle(user: SessionUser, id: string, cancel: boolean) {
  const row = await loadRepaymentFor(user, id)
  if (row.status === 'success') return { status: 'success' }
  if (row.status !== 'pending' || !row.reference) {
    return { status: 'failed', message: "The payment didn't go through. Nothing was charged. Start again." }
  }

  let charge: Charge | undefined
  try { charge = await checkCharge(row.reference) } catch (err) {
    if (!cancel) return { status: 'pending', message: paystackMessage(err) }
  }

  if (charge?.status === 'success') {
    if (charge.amount !== toPesewas(row.amount)) {
      await rpc('audit', {
        p_actor: user.id, p_action: 'payment.amount_mismatch', p_entity: 'repayment', p_entity_id: id,
        p_meta: { reference: row.reference, paid: charge.amount, expected: toPesewas(row.amount) },
      })
      throw new ApiError(409, 'The amount paid does not match. Check Paystack.', 'AMOUNT_MISMATCH')
    }
    await rpc('confirm_repayment', { p_repayment: id })
    return { status: 'success' }
  }

  const waited = (Date.now() - new Date(row.created_at).getTime()) / 1000
  if (charge?.status === 'failed' && !cancel && waited < MIN_APPROVAL_SECONDS) {
    return { status: 'pending', message: 'Waiting for the customer to approve…' }
  }
  if (charge?.status === 'failed' || cancel) {
    await rpc('fail_repayment', { p_repayment: id, p_reason: cancel ? 'cancelled by staff' : (charge?.gateway_response ?? 'not approved') })
    return {
      status: 'failed',
      message: cancel
        ? 'Payment cancelled. If the customer approves late, it will still be recorded.'
        : `${charge?.gateway_response ?? 'The customer did not approve.'} Nothing was charged.`,
    }
  }
  return { status: 'pending', requires_otp: charge?.status === 'send_otp', message: charge?.display_text ?? 'Waiting for the customer to approve…' }
}

export const GET = route('sell', async ({ req, user }) =>
  json(await settle(user, uuid.parse(new URL(req.url).searchParams.get('id')), false)))

export const POST = route('sell', async ({ req, user }) => {
  const { id } = await readJson(req, z.object({ id: uuid }))
  return json(await settle(user, id, true))
})
