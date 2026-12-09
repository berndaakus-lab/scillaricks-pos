import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { rpc } from '@/lib/supabase-admin'
import { can } from '@/lib/permissions'
import { loadSaleFor, toReceipt, uuid } from '@/lib/sales'

const body = z.object({
  reason: z.string().trim().min(3, 'Give a reason (at least 3 letters).').max(200),
  manager_pin: z.string().regex(/^\d{4,8}$/).optional(),
})

// Voiding puts the bottles back on the shelf. Owner/manager can do it directly;
// a cashier needs an owner's or manager's PIN typed on their screen.
// MoMo money is NOT returned automatically: send it back from the shop's MoMo phone.
export const POST = route('sell', async ({ req, user, params }) => {
  const id = uuid.parse(params.id)
  const { reason, manager_pin } = await readJson(req, body)
  await loadSaleFor(user, id) // 404 for someone else's sale

  let approver = user.id
  if (!can(user, 'void')) {
    if (!manager_pin) throw new ApiError(403, 'A manager or the owner must enter their PIN to void a sale.', 'NEEDS_APPROVAL')
    const approved = await rpc<string | null>('approve_with_manager_pin', { p_requester: user.id, p_pin: manager_pin })
    if (!approved) throw new ApiError(403, "That manager PIN wasn't accepted.", 'NEEDS_APPROVAL')
    approver = approved
  }

  await rpc('void_sale', { p_sale: id, p_actor: user.id, p_approver: approver, p_reason: reason })
  return json({ sale: await toReceipt(await loadSaleFor(user, id)) })
})
