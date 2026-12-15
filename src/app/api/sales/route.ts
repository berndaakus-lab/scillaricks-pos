import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { db, must, rpc } from '@/lib/supabase-admin'
import { can } from '@/lib/permissions'
import { assertCanDiscount, cartSchema, customerArgs, customerSchema, dateLateSale, lateSaleAtSchema, lateSaleTime, loadSale, toReceipt, uuid } from '@/lib/sales'
import type { SaleRow } from '@/lib/types'

const cashSale = z.object({
  client_ref: uuid,                                   // one per payment attempt: retries can't double-charge
  items: cartSchema,
  discount: z.number().min(0).max(10_000_000).default(0),
  tendered: z.number().positive().max(10_000_000),
  customer: customerSchema,
  note: z.string().trim().max(200).optional(),
  sale_at: lateSaleAtSchema,                          // owner only: the sale happened on an earlier day
})

// Take a cash sale. Prices and stock are decided in the database, never by the browser.
export const POST = route('sell', async ({ req, user }) => {
  const b = await readJson(req, cashSale)
  assertCanDiscount(user, b.discount)
  const c = customerArgs(b.customer)
  const when = await lateSaleTime(user, b.sale_at)

  const saleId = await rpc<string>('create_sale', {
    p_cashier: user.id, p_client_ref: b.client_ref, p_items: b.items, p_discount: b.discount,
    p_customer_phone: c.phone, p_customer_name: c.name, p_opt_in: c.opt_in,
    p_method: 'cash', p_tendered: b.tendered, p_status: 'paid', p_note: b.note ?? null,
  })
  await dateLateSale(saleId, user, when)
  const sale = await loadSale(saleId)
  if (!sale) throw new ApiError(500, 'The sale was saved but could not be loaded.')
  return json({ sale: await toReceipt(sale) }, 201)
})

const DATE = /^\d{4}-\d{2}-\d{2}$/

// Sales list. Managers/owner: any day, any cashier. Cashiers: only their own sales from today.
export const GET = route('sell', async ({ req, user }) => {
  const url = new URL(req.url)
  const today = new Date().toISOString().slice(0, 10) // Ghana is UTC+0, so UTC dates are shop dates
  let date = url.searchParams.get('date') ?? today
  if (!DATE.test(date)) throw new ApiError(400, 'Bad date.')
  const all = can(user, 'sales:all')
  if (!all) date = today

  const next = new Date(`${date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)

  let q = db().from('sales')
    .select('id, receipt_no, status, total, created_at, paid_at, cashier:staff!cashier_id(name), customer:customers(name, phone), payments(method, status), items:sale_items(qty)')
    .in('status', ['paid', 'voided'])
    .gte('created_at', `${date}T00:00:00Z`).lt('created_at', next.toISOString())
    .order('created_at', { ascending: false })
    .limit(300)
  if (!all) q = q.eq('cashier_id', user.id)

  // Search by receipt number or a customer's phone. Only [A-Za-z0-9-] reaches the filter string.
  const term = (url.searchParams.get('q') ?? '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 30)
  if (term) {
    const digits = term.replace(/\D/g, '')
    let ids: string[] = []
    if (digits.length >= 4) {
      const custs = must(await db().from('customers').select('id').like('phone', `%${digits}%`).limit(20)) as { id: string }[]
      ids = custs.map(x => x.id)
    }
    q = ids.length ? q.or(`receipt_no.ilike.%${term}%,customer_id.in.(${ids.join(',')})`) : q.ilike('receipt_no', `%${term}%`)
  }

  const sales = must(await q) as unknown as SaleRow[]
  // Mark credit sales. A separate, forgiving query: the list still works without migration 005.
  if (sales.length) {
    const { data: debts } = await db().from('debts').select('sale_id').in('sale_id', sales.map(s => s.id))
    const owed = new Set((debts ?? []).map(d => d.sale_id as string))
    for (const s of sales) s.on_credit = owed.has(s.id)
  }
  return json({ sales, date })
})
