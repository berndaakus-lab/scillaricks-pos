import type { NextRequest } from 'next/server'
import { confirmPayment } from '../../../../lib/orders'
import { validSignature } from '../../../../lib/paystack'

// Paystack calls this when money arrives: the safety net for customers who close the page.
// Set in Paystack → Settings → API Keys & Webhooks → https://scillaricksperfumery.com/api/paystack/webhook
// Protected by the signature over the raw body, then re-checked with Paystack.
export async function POST(req: NextRequest) {
  const raw = await req.text()
  if (!validSignature(raw, req.headers.get('x-paystack-signature'))) return new Response('invalid signature', { status: 401 })
  try {
    const event = JSON.parse(raw) as { event?: string; data?: { reference?: string } }
    const reference = event.data?.reference
    if (event.event === 'charge.success' && reference?.startsWith('SCW-')) await confirmPayment(reference)
  } catch (err) {
    console.error('[webhook]', err instanceof Error ? err.message : err)
    return new Response('retry', { status: 500 }) // Paystack sends it again
  }
  return new Response('ok')
}
