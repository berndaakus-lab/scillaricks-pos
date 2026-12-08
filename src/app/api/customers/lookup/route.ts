import { route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, rpc } from '@/lib/supabase-admin'
import { normalizePhone } from '@/lib/phone'

// Before giving credit: have we met this number, and do they already owe?
export const GET = route('sell', async ({ req }) => {
  const phone = normalizePhone(new URL(req.url).searchParams.get('phone'))
  if (!phone) return json({ customer: null })
  const { data } = await db().from('customers').select('id, name').eq('phone', phone).maybeSingle()
  if (!data) return json({ customer: null })
  const owes = Number(await rpc<number>('customer_owes', { p_customer: data.id }))
  return json({ customer: { name: data.name as string | null, owes } })
})
