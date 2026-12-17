import 'server-only'
import { cache } from 'react'
import { db, must } from './db'
import { normalizePhone } from './format'

export type Momo = { network: string; number: string | null; name: string | null; merchantId: string | null }

/** Name, contacts and Mobile Money details come from the POS Settings page. */
export const getShop = cache(async () => {
  const s = must(await db().from('settings').select('shop_name, address, phone, momo_network, momo_number, momo_name, momo_merchant_id').single()) as {
    shop_name: string; address: string | null; phone: string | null
    momo_network: string | null; momo_number: string | null; momo_name: string | null; momo_merchant_id: string | null
  }
  const whatsappNumber = (s.phone ?? '').split(/[/,;|]|\bor\b/i).map(normalizePhone).find(Boolean) ?? null
  const momo: Momo | null = s.momo_number || s.momo_merchant_id
    ? { network: s.momo_network ?? 'MoMo', number: s.momo_number, name: s.momo_name, merchantId: s.momo_merchant_id }
    : null
  return { name: s.shop_name, address: s.address, phone: s.phone, whatsapp: whatsappNumber, momo }
})

export type Zone = { id: string; name: string; fee: number; is_active: boolean }

export async function getZones(activeOnly = true): Promise<Zone[]> {
  let q = db().from('web_zones').select('id, name, fee, is_active').order('fee').order('name')
  if (activeOnly) q = q.eq('is_active', true)
  return (must(await q) as Zone[]).map(z => ({ ...z, fee: Number(z.fee) }))
}
