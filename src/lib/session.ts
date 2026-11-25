import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { SignJWT, jwtVerify } from 'jose'
import { env } from './env'
import { db } from './supabase-admin'
import type { Role } from './permissions'

// Signed, httpOnly, SameSite=Strict cookie. In production it gets the __Host- prefix,
// which makes browsers insist on Secure + Path=/ + no Domain.
export const SESSION_COOKIE = process.env.NODE_ENV === 'production' ? '__Host-sc_session' : 'sc_session'
const MAX_AGE = 12 * 60 * 60 // one shop day

export type SessionUser = { id: string; name: string; username: string; role: Role }

const key = () => new TextEncoder().encode(env().SESSION_SECRET)

export async function createSession(staff: { id: string; session_version: number }) {
  const token = await new SignJWT({ sv: staff.session_version })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(staff.id)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key())

  ;(await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: MAX_AGE,
  })
}

export async function clearSession() {
  ;(await cookies()).set(SESSION_COOKIE, '', {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: 0,
  })
}

/**
 * The signed-in person, or null. The cookie only proves who they are; what they
 * may do is read from the database on EVERY request, so disabling a login, changing
 * a role or resetting a PIN takes effect immediately (session_version).
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  if (!token) return null

  let sub: string | undefined
  let sv: number | undefined
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] })
    sub = payload.sub
    sv = typeof payload.sv === 'number' ? payload.sv : undefined
  } catch {
    return null
  }
  if (!sub || sv === undefined) return null

  const { data } = await db()
    .from('staff')
    .select('id, name, username, role, is_active, session_version')
    .eq('id', sub)
    .maybeSingle()

  if (!data || !data.is_active || data.session_version !== sv) return null
  return { id: data.id, name: data.name, username: data.username, role: data.role as Role }
})
