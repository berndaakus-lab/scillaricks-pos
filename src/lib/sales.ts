import 'server-only'
import { z } from 'zod'
import { db, must, rpc } from './supabase-admin'
import { ApiError } from './errors'
import { normalizePhone } from './phone'
import { can } from './permissions'
import type { SessionUser } from './session'
import type { Receipt, SaleDebt, SaleDetail, ShopInfo } from './types'

export const SALE_SELECT = `
  id, receipt_no, status, subtotal, discount, total, note, created_at, paid_at, voided_at, void_reason, cashier_id,
  items:sale_items(id, product_name, brand, size_label, qty, unit_price, line_total),
  payments(id, method, amount, tendered, change_given, status, reference, momo_phone, created_at),
  customer:customers(name, phone),
  cashier:staff!cashier_id(name)
`

type RawSale = SaleDetail & { cashier_id: string | null }

export async function loadSale(id: string): Promise<RawSale | null> {
  const { data, error } = await db().from('sales').select(SALE_SELECT).eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const sale = data as unknown as RawSale
  sale.items.sort((a, b) => a.product_name.localeCompare(b.product_name))
  return sale
}

/** Load a sale for this user, or throw 404. Cashiers only ever see their own. */
export async function loadSaleFor(user: SessionUser, id: string): Promise<RawSale> {
  const sale = await loadSale(id)
  if (!sale || (!can(user, 'sales:all') && sale.cashier_id !== user.id)) {
    throw new ApiError(404, 'Sale not found.', 'NOT_FOUND')
  }
  return sale
}

export async function getShop(): Promise<ShopInfo> {
  // '*' with defaults: the app still loads if migration 005 has not been run yet.
  const d = must(await db().from('settings').select('*').single()) as Partial<ShopInfo>
  return {
    shop_name: d.shop_name!, address: d.address ?? null, phone: d.phone ?? null, receipt_footer: d.receipt_footer ?? '',
    allow_negative_stock: !!d.allow_negative_stock, idle_lock_minutes: d.idle_lock_minutes ?? 10,
    credit_limit: Number(d.credit_limit ?? 0), credit_days: d.credit_days ?? 14,
    momo_network: d.momo_network ?? null, momo_number: d.momo_number ?? null,
    momo_name: d.momo_name ?? null, momo_merchant_id: d.momo_merchant_id ?? null,
  }
}

export async function toReceipt(sale: RawSale): Promise<Receipt> {
  const { cashier_id: _omit, ...rest } = sale
  // Looked up on its own so ordinary sales still load if migration 005 is missing.
  const { data: debt } = await db().from('debts').select('amount, paid_amount, due_date, status').eq('sale_id', sale.id).maybeSingle()
  // Same for sales entered late (migration 007): when it was really keyed in, or null.
  const { data: late } = await db().from('sales').select('entered_at').eq('id', sale.id).maybeSingle()
  return {
    ...rest, shop: await getShop(), debt: (debt as SaleDebt | null) ?? null,
    entered_at: (late as { entered_at: string | null } | null)?.entered_at ?? null,
  }
}

// ── a sale rung up for an earlier day (owner only, migration 007) ─────────

/** "2026-12-14T18:00": the day and time (Ghana time) the sale really happened. */
export const lateSaleAtSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Enter a valid date and time.').optional()

/**
 * Checks the permission and the date BEFORE anything is created, so a bad request never leaves a sale
 * behind. Returns the time as an ISO string, or null for an ordinary sale.
 */
export async function lateSaleTime(user: SessionUser, saleAt: string | undefined): Promise<string | null> {
  if (!saleAt) return null
  if (!can(user, 'backdate')) throw new ApiError(403, 'Only the owner can enter a sale for an earlier day.', 'FORBIDDEN')
  const when = new Date(`${saleAt}:00Z`) // Ghana is UTC+0, so this is shop time
  if (Number.isNaN(when.getTime())) throw new ApiError(400, 'Enter a valid date and time.', 'INVALID_SALE_DATE')
  const iso = when.toISOString()
  await rpc('check_sale_date', { p_when: iso })
  return iso
}

/** Moves the just-created sale to its real day. Safe to repeat: a retry with the same date does nothing. */
export async function dateLateSale(saleId: string, user: SessionUser, when: string | null) {
  if (when) await rpc('backdate_sale', { p_sale: saleId, p_when: when, p_actor: user.id })
}

// ── request pieces shared by the cash and MoMo routes ────────────────────

export const uuid = z.string().uuid()

export const cartSchema = z.array(z.object({
  variant_id: uuid,
  qty: z.number().int().min(1).max(999),
})).min(1, 'The cart is empty.').max(100)

export const customerSchema = z.object({
  phone: z.string().max(20).optional(),
  name: z.string().trim().max(80).optional(),
  opt_in: z.boolean().default(false),
}).optional()

/** Returns the customer args for create_sale, or throws a 400 on a bad phone. */
export function customerArgs(c: z.infer<typeof customerSchema>, fallbackPhone?: string) {
  const raw = c?.phone?.trim() || fallbackPhone
  if (!raw) return { phone: null, name: null, opt_in: false }
  const phone = normalizePhone(raw)
  if (!phone) throw new ApiError(400, 'Enter a valid 10-digit phone number.', 'INVALID_PHONE')
  return { phone, name: c?.name || null, opt_in: !!c?.opt_in }
}

export function assertCanDiscount(user: SessionUser, discount: number) {
  if (discount > 0 && !can(user, 'discount')) {
    throw new ApiError(403, 'Only a manager or the owner can give a discount.', 'FORBIDDEN')
  }
}
