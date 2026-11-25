import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env } from './env'

let client: SupabaseClient | undefined

/**
 * The only door to the database. Uses the service-role key, so it must never be
 * imported from client code (the `server-only` import above makes the build fail if it is).
 */
export function db(): SupabaseClient {
  if (!client) {
    const e = env()
    client = createClient(e.SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
    })
  }
  return client
}

/** Call a SQL function; throws Error(message) so DB error codes reach errors.ts. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db().rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

/** Unwrap a PostgREST result or throw. Cast the result at the call site, e.g. must(res) as Row[]. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function must(res: { data: any; error: { message: string } | null }): any {
  if (res.error) throw new Error(res.error.message)
  return res.data
}
