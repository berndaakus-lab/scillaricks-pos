import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { SignJWT, jwtVerify } from 'jose'
import { db } from './db'
import { env } from './env'

// Staff sign in with the same username and PIN as on the till. Owners and managers only.
// The shop has its own cookie and secret; it never touches the till's sessions.
const COOKIE = process.env.NODE_ENV === 'production' ? '__Host-sc_shop_staff' : 'sc_shop_staff'
const MAX_AGE = 12 * 60 * 60
const options = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/' }
const key = () => new TextEncoder().encode(env.sessionSecret())

export const canManage = (role: string | null) => role === 'owner' || role === 'manager'

export async function createStaffSession(id: string, sessionVersion: number) {
  const token = await new SignJWT({ sv: sessionVersion })
    .setProtectedHeader({ alg: 'HS256' }).setSubject(id).setIssuedAt().setExpirationTime(`${MAX_AGE}s`).sign(key())
  ;(await cookies()).set(COOKIE, token, { ...options, maxAge: MAX_AGE })
}

export async function clearStaffSession() {
  ;(await cookies()).set(COOKIE, '', { ...options, maxAge: 0 })
}

/** Re-read from the database every time, so a disabled login or changed PIN takes effect at once. */
export const getStaff = cache(async (): Promise<{ id: string; name: string } | null> => {
  const token = (await cookies()).get(COOKIE)?.value
  if (!token) return null
  let id: string | undefined
  let sv: unknown
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] })
    id = payload.sub
    sv = payload.sv
  } catch {
    return null
  }
  if (!id) return null
  const { data } = await db().from('staff').select('id, name, role, is_active, session_version').eq('id', id).maybeSingle()
  if (!data || !data.is_active || data.session_version !== sv || !canManage(data.role)) return null
  return { id: data.id, name: data.name }
})

/** Call at the top of every staff page AND every staff action. */
export async function requireStaff() {
  return (await getStaff()) ?? redirect('/manage/login')
}
