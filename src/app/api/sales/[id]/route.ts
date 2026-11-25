import { route } from '@/lib/api'
import { json } from '@/lib/errors'
import { loadSaleFor, toReceipt, uuid } from '@/lib/sales'

export const GET = route('sell', async ({ user, params }) => {
  const id = uuid.parse(params.id)
  return json({ sale: await toReceipt(await loadSaleFor(user, id)) })
})
