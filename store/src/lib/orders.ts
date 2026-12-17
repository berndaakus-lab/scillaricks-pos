import 'server-only'
import { db, must, rpc } from './db'
import { verifyPayment } from './paystack'

export type OrderStatus = 'pending' | 'cod' | 'cod_out' | 'paid' | 'ready' | 'completed' | 'cancelled' | 'expired' | 'problem'

export type Order = {
  id: string; number: number; token: string; reference: string; pay_url: string | null; status: OrderStatus; pay_method: 'online' | 'delivery'
  customer_name: string; phone: string; fulfilment: 'delivery' | 'pickup'; zone_name: string | null; address: string | null
  subtotal: number; delivery_fee: number; total: number; problem: string | null
  created_at: string; expires_at: string
  lines: { product_name: string; size_label: string; qty: number; unit_price: number }[]
}

export const ORDER_SELECT = 'id, number, token, reference, pay_url, status, pay_method, customer_name, phone, fulfilment, zone_name, address, subtotal, delivery_fee, total, problem, created_at, expires_at, lines:web_order_lines(product_name, size_label, qty, unit_price)'

export async function orderByToken(token: string): Promise<Order | null> {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null
  return must(await db().from('web_orders').select(ORDER_SELECT).eq('token', token).maybeSingle()) as Order | null
}

/**
 * Asks Paystack whether this reference was paid and, if so, records it. Used by the customer's
 * return page and by the webhook; the database makes a second call harmless.
 */
export async function confirmPayment(reference: string): Promise<void> {
  const tx = await verifyPayment(reference)
  if (tx.status === 'success' && tx.currency === 'GHS') {
    await rpc('web_mark_paid', { p_reference: reference, p_pesewas: tx.amount })
  }
}
