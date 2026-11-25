import 'server-only'
import { redirect } from 'next/navigation'
import { getCurrentUser } from './session'
import { can, type Perm } from './permissions'

/** For restricted pages: send people without the permission back to the till. (The API enforces it too.) */
export async function requirePerm(perm: Perm) {
  const user = await getCurrentUser()
  if (!user) redirect('/login?expired=1')
  if (!can(user, perm)) redirect('/sell')
}
