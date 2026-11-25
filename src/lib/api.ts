import 'server-only'
import type { NextRequest } from 'next/server'
import type { ZodType, ZodTypeDef } from 'zod'
import { ApiError, errorResponse, json } from './errors'
import { getCurrentUser, type SessionUser } from './session'
import { can, type Perm } from './permissions'

/**
 * CSRF guard for anything that changes data. The session cookie is SameSite=Strict
 * already; this is the second lock: browsers always send Origin on cross-site and
 * same-site POSTs, and it must be our own host.
 */
export function guardOrigin(req: NextRequest) {
  if (req.method === 'GET' || req.method === 'HEAD') return
  const origin = req.headers.get('origin')
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  let originHost: string | null = null
  try { originHost = origin ? new URL(origin).host : null } catch { /* malformed */ }
  if (!originHost || !host || originHost !== host) {
    throw new ApiError(403, 'Request blocked.', 'BAD_ORIGIN')
  }
}

export function clientIp(req: NextRequest): string {
  return req.headers.get('x-real-ip')
    ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    ?? 'unknown'
}

/** Parse + validate a JSON body. Unknown keys are dropped by the schema. */
export async function readJson<T>(req: NextRequest, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
  const type = req.headers.get('content-type') ?? ''
  if (!type.includes('application/json')) throw new ApiError(415, 'Send JSON.', 'BAD_CONTENT_TYPE')
  let raw: unknown
  try { raw = await req.json() } catch { throw new ApiError(400, 'The request body is not valid JSON.') }
  return schema.parse(raw)
}

type Ctx = { req: NextRequest; user: SessionUser; params: Record<string, string> }

/**
 * Wrap a route handler: origin check → signed-in user → permission → handler.
 * Everything thrown becomes a clean JSON error (src/lib/errors.ts).
 *   export const POST = route('sell', async ({ req, user }) => json({ ok: true }))
 */
export function route(perm: Perm | null, handler: (ctx: Ctx) => Promise<Response>) {
  return async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      guardOrigin(req)
      const user = await getCurrentUser()
      if (!user) return json({ message: 'Please log in.', code: 'UNAUTHENTICATED' }, 401)
      if (perm && !can(user, perm)) return json({ message: 'Your role cannot do that.', code: 'FORBIDDEN' }, 403)
      return await handler({ req, user, params: await ctx.params })
    } catch (err) {
      return errorResponse(err)
    }
  }
}
