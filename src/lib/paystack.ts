import 'server-only'
import crypto from 'node:crypto'
import { env } from './env'
import { ApiError } from './errors'
import { detectNetwork } from './phone'
import { toPesewas } from './money'

const BASE = 'https://api.paystack.co'

export class PaystackError extends Error {}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const secret = env().PAYSTACK_SECRET_KEY
  if (!secret) throw new ApiError(503, 'Mobile Money is not set up yet. Add the Paystack key, or take cash.', 'MOMO_NOT_CONFIGURED')
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    })
  } catch {
    throw new PaystackError('Could not reach Paystack. Check the internet connection.')
  }
  const body = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null
  if (!res.ok || !body?.status) throw new PaystackError(body?.message ?? 'The payment request failed.')
  return body.data as T
}

export type Charge = {
  status: 'success' | 'failed' | 'pending' | 'send_otp' | 'pay_offline' | 'timeout' | string
  amount?: number              // pesewas
  channel?: string
  display_text?: string
  gateway_response?: string
}

/** Start a Mobile Money prompt on the customer's phone. amount is in cedis. */
export function chargeMomo(p: { phone: string; amount: number; reference: string; metadata: Record<string, string> }) {
  return call<Charge>('/charge', {
    method: 'POST',
    body: {
      amount: toPesewas(p.amount),
      email: `${p.phone}@${env().PAYSTACK_EMAIL_DOMAIN}`,
      currency: 'GHS',
      mobile_money: { phone: p.phone, provider: detectNetwork(p.phone) },
      reference: p.reference,
      metadata: { source: 'scillaricks-pos', ...p.metadata },
    },
  })
}

export const submitOtp = (reference: string, otp: string) =>
  call<Charge>('/charge/submit_otp', { method: 'POST', body: { otp, reference } })

/** Poll an in-flight charge (also shows "send_otp" when the network wants a code). */
export const checkCharge = (reference: string) => call<Charge>(`/charge/${encodeURIComponent(reference)}`)

/** The authoritative record of a finished transaction. Used by the webhook. */
export const verifyTransaction = (reference: string) =>
  call<Charge>(`/transaction/verify/${encodeURIComponent(reference)}`)

/** Paystack signs the raw webhook body with HMAC-SHA512 using the secret key. */
export function validWebhookSignature(rawBody: string, signature: string | null): boolean {
  const secret = env().PAYSTACK_SECRET_KEY
  if (!secret || !signature) return false
  const expected = crypto.createHmac('sha512', secret).update(rawBody).digest('hex')
  const a = Buffer.from(expected, 'hex')
  let b: Buffer
  try { b = Buffer.from(signature, 'hex') } catch { return false }
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export function paystackMessage(err: unknown): string {
  if (err instanceof ApiError || err instanceof PaystackError) return err.message
  return 'The payment request failed.'
}
