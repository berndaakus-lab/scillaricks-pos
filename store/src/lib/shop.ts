import 'server-only'
import { cache } from 'react'
import { db, must } from './db'
import { normalizePhone } from './format'

/** Name and contacts come from the POS Settings page. */
export const getShop = cache(async () => {
  const s = must(await db().from('settings').select('shop_name, address, phone').single()) as { shop_name: string; address: string | null; phone: string | null }
  const whatsappNumber = (s.phone ?? '').split(/[/,;|]|\bor\b/i).map(normalizePhone).find(Boolean) ?? null
  return { name: s.shop_name, address: s.address, phone: s.phone, whatsapp: whatsappNumber }
})

export type Zone = { id: string; name: string; fee: number; is_active: boolean }

export async function getZones(activeOnly = true): Promise<Zone[]> {
  let q = db().from('web_zones').select('id, name, fee, is_active').order('fee').order('name')
  if (activeOnly) q = q.eq('is_active', true)
  return (must(await q) as Zone[]).map(z => ({ ...z, fee: Number(z.fee) }))
}
