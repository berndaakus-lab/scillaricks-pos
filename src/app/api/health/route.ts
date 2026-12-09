import { env } from '@/lib/env'
import { db } from '@/lib/supabase-admin'
import { json } from '@/lib/errors'

// Setup check: open /api/health after deploying. It says which step fails, by category only:
// no values, table names or SQL. Safe to leave public.
export const dynamic = 'force-dynamic'

const why = (e: { code?: string; message?: string }) => {
  if (e.code === '42501') return 'permission denied: the key is probably not the service_role key, or 003_security.sql was run before the other files'
  if (e.code === 'PGRST202') return 'function missing: run 002_functions.sql'
  if (e.code === '42P01' || e.code === 'PGRST205') return 'table missing: run 001_schema.sql'
  if (/invalid api key|jwt/i.test(e.message ?? '')) return 'the Supabase key is not accepted: copy the service_role key again'
  if (/fetch failed|enotfound/i.test(e.message ?? '')) return 'cannot reach SUPABASE_URL: check the project URL'
  return `database error ${e.code || 'unknown'}`
}

export async function GET() {
  const checks: Record<string, string> = {}
  try { env(); checks.environment = 'ok' } catch (e) {
    checks.environment = (e instanceof Error ? e.message : 'invalid').replace(/\. See .*$/, '')
    return json({ ok: false, checks }, 503)
  }
  const tables = await db().from('settings').select('id').limit(1)
  checks.tables = tables.error ? why(tables.error) : 'ok'
  const fn = await db().rpc('business_date')
  checks.functions = fn.error ? why(fn.error) : 'ok'
  const login = await db().rpc('pin_policy_ok', { p_role: 'owner', p_pin: '482916' })
  checks.login_function = login.error ? why(login.error) : 'ok'
  const debts = await db().from('debts').select('id').limit(1)
  checks.debtors = debts.error ? 'not set up: run 005_debtors.sql' : 'ok'
  const momo = await db().from('settings').select('momo_number').limit(1)
  checks.momo = momo.error ? 'not set up: run 006_manual_momo.sql' : 'ok'
  const ok = Object.values(checks).every(v => v === 'ok')
  return json({ ok, checks }, ok ? 200 : 503)
}
