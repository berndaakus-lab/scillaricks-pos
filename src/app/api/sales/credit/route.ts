import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { rpc } from '@/lib/supabase-admin'
import { can } from '@/lib/permissions'
import { normalizePhone } from '@/lib/phone'
import { assertCanDiscount, cartSchema, loadSale, toReceipt, uuid } from '@/lib/sales'

const body = z.object({
  client_ref: uuid,
  items: cartSchema,
  discount: z.number().min(0).max(10_000_000).default(0),
  customer: z.object({
    phone: z.string().max(20),
    name: z.string().trim().min(1, "Enter the customer's name.").max(80),
  }),
  deposit: z.number().min(0).max(10_000_000).default(0),   // cash paid now
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a pay-by date.'),
  manager_pin: z.string().regex(/^\d{4,8}$/).optional(),
  note: z.string().trim().max(200).optional(),
})

// "Pay later": the bottles leave now, what isn't paid becomes a debt.
// Owner and manager may allow it; a cashier needs one of them to type their PIN.
export const POST = route('sell', async ({ req, user }) => {
  const b = await readJson(req, body)
  assertCanDiscount(user, b.discount)
  const phone = normalizePhone(b.customer.phone)
  if (!phone) throw new ApiError(400, 'Enter a valid 10-digit phone number.', 'INVALID_PHONE')

  let approver = user.id
  if (!can(user, 'credit')) {
    if (!b.manager_pin) throw new ApiError(403, 'A manager or the owner must enter their PIN to sell on credit.', 'NEEDS_APPROVAL')
    const approved = await rpc<string | null>('approve_with_manager_pin', { p_requester: user.id, p_pin: b.manager_pin })
    if (!approved) throw new ApiError(403, "That manager PIN wasn't accepted.", 'NEEDS_APPROVAL')
    approver = approved
  }

  const saleId = await rpc<string>('create_credit_sale', {
    p_cashier: user.id, p_approver: approver, p_client_ref: b.client_ref, p_items: b.items, p_discount: b.discount,
    p_phone: phone, p_name: b.customer.name, p_deposit: b.deposit, p_due: b.due_date, p_note: b.note ?? null,
  })
  const sale = await loadSale(saleId)
  if (!sale) throw new ApiError(500, 'The sale was saved but could not be loaded.')
  return json({ sale: await toReceipt(sale) }, 201)
})
