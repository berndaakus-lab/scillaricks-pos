import type { NextRequest } from 'next/server'
import { guardOrigin } from '@/lib/api'
import { errorResponse, json } from '@/lib/errors'
import { clearSession } from '@/lib/session'

export async function POST(req: NextRequest) {
  try {
    guardOrigin(req)
    await clearSession()
    return json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}
