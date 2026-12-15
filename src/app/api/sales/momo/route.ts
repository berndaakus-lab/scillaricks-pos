import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { rpc } from '@/lib/supabase-admin'
import { assertCanDiscount, cartSchema, customerArgs, customerSchema, dateLateSale, lateSaleAtSchema, lateSaleTime, loadSale, toReceipt, uuid } from '@/lib/sales'

const body = z.object({
  client_ref: uuid,
  items: cartSchema,
  discount: z.number().min(0).max(10_000_000).default(0),
  reference: z.string().trim().min(1, 'Enter the transaction ID from the MoMo message.').max(60),
  customer: customerSchema,
  note: z.string().trim().max(200).optional(),
  sale_at: lateSaleAtSchema,                          // owner only: the sale happened on an earlier day
})

// The customer has sent money to the shop's own MoMo number and the cashier has seen the message.
// The transaction ID is recorded and can only ever be used once.
export const POST = route('sell', async ({ req, user }) => {
  const b = await readJson(req, body)
  assertCanDiscount(user, b.discount)
  const c = customerArgs(b.customer)
  const when = await lateSaleTime(user, b.sale_at)

  const saleId = await rpc<string>('create_momo_sale', {
    p_cashier: user.id, p_client_ref: b.client_ref, p_items: b.items, p_discount: b.discount,
    p_phone: c.phone, p_name: c.name, p_opt_in: c.opt_in, p_reference: b.reference, p_note: b.note ?? null,
  })
  await dateLateSale(saleId, user, when)
  const sale = await loadSale(saleId)
  if (!sale) throw new ApiError(500, 'The sale was saved but could not be loaded.')
  return json({ sale: await toReceipt(sale) }, 201)
})
