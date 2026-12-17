import 'server-only'
import crypto from 'node:crypto'
import { env } from './env'

export class PaystackError extends Error {}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const key = env.paystackKey()
  if (!key) throw new PaystackError('Online payment is not set up yet.')
  let res: Response
  try {
    res = await fetch(`https://api.paystack.co${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    })
  } catch {
    throw new PaystackError('Could not reach Paystack. Try again.')
  }
  const out = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null
  if (!res.ok || !out?.status) throw new PaystackError(out?.message ?? 'The payment request failed.')
  return out.data as T
}

/** Opens a Paystack payment page limited to Mobile Money. amount is in cedis. */
export function startPayment(p: { amount: number; phone: string; reference: string; returnTo: string }) {
  return call<{ authorization_url: string }>('/transaction/initialize', {
    amount: Math.round(p.amount * 100),
    email: `${p.phone}@scillaricksperfumery.com`, // Paystack requires one; customers only give a phone number
    currency: 'GHS',
    reference: p.reference,
    callback_url: p.returnTo,
    channels: ['mobile_money'],
    metadata: { source: 'scillaricks-store', cancel_action: p.returnTo },
  })
}

/** Paystack's own record of a payment: the only thing we trust. */
export const verifyPayment = (reference: string) =>
  call<{ status: string; amount: number; currency: string }>(`/transaction/verify/${encodeURIComponent(reference)}`)

/** Paystack signs the raw webhook body with HMAC-SHA512 using the secret key. */
export function validSignature(raw: string, signature: string | null): boolean {
  const key = env.paystackKey()
  if (!key || !signature) return false
  const expected = crypto.createHmac('sha512', key).update(raw).digest()
  const given = Buffer.from(signature, 'hex')
  return expected.length === given.length && crypto.timingSafeEqual(expected, given)
}
