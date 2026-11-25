import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { paystackMessage, submitOtp } from '@/lib/paystack'
import { loadSaleFor, uuid } from '@/lib/sales'

// Some networks ask the customer for a code (OTP / voucher) before approving.
export const POST = route('sell', async ({ req, user }) => {
  const { sale_id, otp } = await readJson(req, z.object({
    sale_id: uuid,
    otp: z.string().trim().regex(/^[A-Za-z0-9]{4,10}$/, 'Enter the code the customer received.'),
  }))
  const sale = await loadSaleFor(user, sale_id)
  const payment = sale.payments.find(p => p.method === 'momo' && p.status === 'pending')
  if (sale.status !== 'pending_payment' || !payment?.reference) throw new ApiError(404, 'No payment is waiting for a code.')

  try {
    const result = await submitOtp(payment.reference, otp)
    return json({ message: result.display_text ?? 'Code sent. Waiting for approval…' })
  } catch (err) {
    throw new ApiError(400, paystackMessage(err), 'PAYSTACK')
  }
})
