import type { NextRequest } from 'next/server'
import { db, rpc } from '@/lib/supabase-admin'
import { validWebhookSignature, verifyTransaction } from '@/lib/paystack'
import { toPesewas } from '@/lib/money'

// Paystack calls this when a payment completes. It is the safety net for the case where the
// tablet closed, lost signal or was cancelled while the customer was still approving.
// Set the URL in Paystack: Settings → API Keys & Webhooks → https://YOUR-DOMAIN/api/webhooks/paystack
//
// Not authenticated by session or Origin (Paystack is the caller). It is protected by:
//   1. the HMAC-SHA512 signature over the raw body, and
//   2. re-checking the transaction with Paystack and matching it to OUR sale and amount.
export async function POST(req: NextRequest) {
  const raw = await req.text()
  if (!validWebhookSignature(raw, req.headers.get('x-paystack-signature'))) {
    return new Response('invalid signature', { status: 401 })
  }

  try {
    const event = JSON.parse(raw) as { event?: string; data?: { reference?: string } }
    const reference = event.data?.reference
    // SCD- = a debtor paying off what they owe
    if (event.event === 'charge.success' && typeof reference === 'string' && reference.startsWith('SCD-')) {
      const { data: repayment } = await db().from('debt_repayments').select('id, amount, status').eq('reference', reference).maybeSingle()
      if (repayment && repayment.status !== 'success') {
        const tx = await verifyTransaction(reference)
        if (tx.status === 'success' && tx.amount === toPesewas(repayment.amount)) {
          await rpc('confirm_repayment', { p_repayment: repayment.id })
        } else {
          await rpc('audit', {
            p_actor: null, p_action: 'payment.webhook_mismatch', p_entity: 'repayment', p_entity_id: repayment.id,
            p_meta: { reference, status: tx.status, paid: tx.amount, expected: toPesewas(repayment.amount) },
          })
        }
      }
    }
    if (event.event === 'charge.success' && typeof reference === 'string' && reference.startsWith('SCP-')) {
      const { data: payment } = await db()
        .from('payments').select('sale_id, sales!inner(total, status)').eq('reference', reference).maybeSingle()

      const sale = payment?.sales as unknown as { total: number; status: string } | undefined
      if (payment && sale && sale.status !== 'paid') {
        const tx = await verifyTransaction(reference)
        if (tx.status === 'success' && tx.amount === toPesewas(sale.total)) {
          await rpc('confirm_payment', { p_sale: payment.sale_id, p_reference: reference, p_channel: tx.channel ?? 'mobile_money' })
        } else {
          await rpc('audit', {
            p_actor: null, p_action: 'payment.webhook_mismatch', p_entity: 'sale', p_entity_id: payment.sale_id,
            p_meta: { reference, status: tx.status, paid: tx.amount, expected: toPesewas(sale.total) },
          })
        }
      }
    }
  } catch (err) {
    // Tell Paystack to retry later.
    console.error('[webhook] failed:', err instanceof Error ? err.message : err)
    return new Response('retry', { status: 500 })
  }
  return new Response('ok', { status: 200 })
}
