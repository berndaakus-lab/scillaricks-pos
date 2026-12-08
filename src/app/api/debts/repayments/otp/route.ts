import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { paystackMessage, submitOtp } from '@/lib/paystack'
import { uuid } from '@/lib/sales'
import { loadRepaymentFor } from '@/lib/repayments'

export const POST = route('sell', async ({ req, user }) => {
  const { id, otp } = await readJson(req, z.object({
    id: uuid,
    otp: z.string().trim().regex(/^[A-Za-z0-9]{4,10}$/, 'Enter the code the customer received.'),
  }))
  const row = await loadRepaymentFor(user, id)
  if (row.status !== 'pending' || !row.reference) throw new ApiError(404, 'No payment is waiting for a code.')
  try {
    const result = await submitOtp(row.reference, otp)
    return json({ message: result.display_text ?? 'Code sent. Waiting for approval…' })
  } catch (err) {
    throw new ApiError(400, paystackMessage(err), 'PAYSTACK')
  }
})
