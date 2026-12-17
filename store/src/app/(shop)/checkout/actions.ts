'use server'
import crypto from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { db, must, rpc } from '../../../lib/db'
import { env } from '../../../lib/env'
import { normalizePhone } from '../../../lib/format'
import { visitorIp } from '../../../lib/ip'
import { getShopState } from '../../../lib/open'
import { startPayment } from '../../../lib/paystack'

// The browser sends only size ids, quantities and contact details. Prices, fees and stock
// are decided by web_place_order in the database.
const items = z.array(z.object({ variant_id: z.string().uuid(), qty: z.number().int().min(1).max(10) })).min(1).max(10)
const form = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().max(20),
  fulfilment: z.enum(['delivery', 'pickup']),
  pay: z.enum(['online', 'delivery']),
  zone: z.string().uuid().optional(),
  address: z.string().trim().max(200).optional(),
})

function message(err: unknown): string {
  const m = err instanceof Error ? err.message : ''
  const stock = m.match(/OUT_OF_STOCK:(.+):(\d+)/)
  if (stock) return stock[2] === '0' ? `${stock[1]} has just sold out.` : `Only ${stock[2]} of ${stock[1]} left. Lower the quantity.`
  if (m.includes('ITEM_UNAVAILABLE')) return 'Something in your cart is no longer sold. Check your cart.'
  if (m.includes('INVALID_QTY')) return 'You can order up to 10 of each, and 10 different items.'
  if (m.includes('NO_ZONE')) return 'Choose your delivery area again.'
  if (m.includes('NO_ADDRESS')) return 'Tell us where to deliver.'
  if (m.includes('TOO_MANY')) return 'Too many orders from you in the last hour. Please message us on WhatsApp.'
  if (m.includes('COD_OPEN')) return 'You already have orders waiting to be paid on delivery. Pay for this one now, or contact us.'
  if (m.includes('COD_DELIVERY_ONLY')) return 'Pay on delivery is for delivered orders only.'
  if (m.includes('BUSY')) return 'The shop is busy. Try again in a few minutes.'
  console.error('[checkout]', m)
  return 'We could not start your order. Please try again.'
}

export async function placeOrder(_prev: { error: string | null }, data: FormData): Promise<{ error: string | null }> {
  if (!(await getShopState()).visible) return { error: 'The shop is not taking orders at the moment.' }
  const parsed = form.safeParse(Object.fromEntries([...data].filter(([k]) => !k.startsWith('$') && k !== 'items' && k !== 'expected')))
  let lines: z.infer<typeof items>
  try { lines = items.parse(JSON.parse(String(data.get('items')))) } catch { return { error: 'Check the quantities in your cart.' } }
  if (!parsed.success) return { error: 'Enter your name and how you want to receive the order.' }
  const b = parsed.data
  const expected = Number(data.get('expected')) // the total the customer was shown
  const phone = normalizePhone(b.phone)
  if (!phone) return { error: 'Enter a 10-digit phone number.' }

  const ip = await visitorIp()
  const token = crypto.randomBytes(18).toString('base64url')

  let next: string
  try {
    const id = await rpc<string>('web_place_order', {
      p_token: token, p_name: b.name, p_phone: phone, p_fulfilment: b.fulfilment,
      p_zone: b.fulfilment === 'delivery' ? b.zone ?? null : null,
      p_address: b.address ?? null, p_items: lines, p_ip: ip, p_pay: b.pay,
    })
    const order = must(await db().from('web_orders').select('reference, total').eq('id', id).single()) as { reference: string; total: number }
    // A promo or a price on the till can change while someone is filling in the form.
    if (expected && Math.abs(Number(order.total) - expected) > 0.005) {
      await rpc('web_release', { p_order: id, p_status: 'cancelled' })
      revalidatePath('/checkout')
      return { error: 'Prices have just changed. Check your new total, then try again.' }
    }
    if (b.pay === 'delivery') {
      next = `/order/${token}`
    } else {
      try {
        const pay = await startPayment({ amount: Number(order.total), phone, reference: order.reference, returnTo: `${env.siteUrl()}/order/${token}` })
        next = pay.authorization_url
      } catch (err) {
        await rpc('web_release', { p_order: id, p_status: 'cancelled' }) // nothing to pay for: free the bottles
        console.error('[checkout] paystack:', err instanceof Error ? err.message : err)
        return { error: 'Mobile Money payment did not start. Please try again.' }
      }
      must(await db().from('web_orders').update({ pay_url: next }).eq('id', id).select('id').single())
    }
  } catch (err) {
    return { error: message(err) }
  }
  redirect(next)
}
