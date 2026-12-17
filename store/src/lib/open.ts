import 'server-only'
import { cache } from 'react'
import { db } from './db'
import { getStaff } from './staff'

/**
 * The on/off switch. `visible` is whether this visitor gets the shop: everyone when it is on,
 * signed-in staff also when it is off. If the switch cannot be read, the shop counts as off.
 */
export const getShopState = cache(async () => {
  const { data, error } = await db().from('web_settings').select('is_open').maybeSingle()
  const open = data?.is_open === true
  const preview = !open && !!(await getStaff())
  return { open, preview, visible: open || preview, ready: !error }
})
