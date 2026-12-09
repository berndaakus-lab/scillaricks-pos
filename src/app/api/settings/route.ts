import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, must } from '@/lib/supabase-admin'
import { normalizePhone } from '@/lib/phone'
import { getShop } from '@/lib/sales'

export const GET = route(null, async () => json({ shop: await getShop() }))

const patch = z.object({
  shop_name: z.string().trim().min(1).max(80),
  address: z.string().trim().max(160).nullable().transform(v => v || null),
  phone: z.string().trim().max(30).nullable().transform(v => v || null),
  receipt_footer: z.string().trim().max(160),
  allow_negative_stock: z.boolean(),
  idle_lock_minutes: z.number().int().min(1).max(120),
  credit_limit: z.number().min(0).max(1_000_000),
  credit_days: z.number().int().min(1).max(180),
  momo_network: z.enum(['MTN', 'Telecel', 'AT']).nullable(),
  momo_number: z.string().trim().max(20).nullable()
    .refine(v => !v || normalizePhone(v) !== null, 'Enter a valid 10-digit MoMo number.')
    .transform(v => (v ? normalizePhone(v) : null)),
  momo_name: z.string().trim().max(80).nullable().transform(v => v || null),
  momo_merchant_id: z.string().trim().max(30).nullable().transform(v => v || null),
}).partial()

export const PATCH = route('settings', async ({ req }) => {
  const b = await readJson(req, patch)
  must(await db().from('settings').update({ ...b, updated_at: new Date().toISOString() }).eq('id', true).select('id').single())
  return json({ shop: await getShop() })
})
