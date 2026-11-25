'use client'
import { useCallback, useEffect, useRef, useState } from 'react'

export class ApiFail extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message) }
}

/** fetch + JSON + friendly errors. A 401 sends the person back to the login screen. */
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
      credentials: 'same-origin',
      signal: opts.signal,
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ApiFail("No connection. Check the internet and try again.", 0, 'OFFLINE')
  }
  const data = await res.json().catch(() => null)
  if (res.status === 401 && !path.startsWith('/api/auth/login')) {
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.location.href = '/login?expired=1'
    }
  }
  if (!res.ok) throw new ApiFail(data?.message ?? 'Something went wrong.', res.status, data?.code)
  return data as T
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')

/** Load data from the API; `reload()` fetches again. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(!!path)
  const seq = useRef(0)

  const load = useCallback(async () => {
    if (!path) return
    const mine = ++seq.current
    setLoading(true)
    try {
      const d = await api<T>(path)
      if (mine === seq.current) { setData(d); setError(null) }
    } catch (e) {
      if (mine === seq.current) setError(errorText(e))
    } finally {
      if (mine === seq.current) setLoading(false)
    }
  }, [path])

  useEffect(() => { load() }, [load])
  return { data, error, loading, reload: load, setData }
}

export const newRef = () => crypto.randomUUID()

export const todayStr = () => new Date().toISOString().slice(0, 10)

const TZ = 'Africa/Accra'
export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: TZ })
export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
export const fmtDateTime = (iso: string) => `${fmtDate(iso)} · ${fmtTime(iso)}`
