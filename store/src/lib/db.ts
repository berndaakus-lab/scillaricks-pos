import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env } from './env'

let client: SupabaseClient | undefined

/** The POS database, with the service-role key. Server code only. */
export function db(): SupabaseClient {
  client ??= createClient(env.supabaseUrl(), env.supabaseKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    // A signal of its own also stops Next re-using an earlier answer within one page render,
    // which would show an order as unpaid right after recording its payment.
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store', signal: init?.signal ?? new AbortController().signal }) },
  })
  return client
}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db().rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function must(res: { data: any; error: { message: string } | null }): any {
  if (res.error) throw new Error(res.error.message)
  return res.data
}
