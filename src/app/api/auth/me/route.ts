import { route } from '@/lib/api'
import { json } from '@/lib/errors'
import { getShop } from '@/lib/sales'

export const GET = route(null, async ({ user }) => json({ user, shop: await getShop() }))
