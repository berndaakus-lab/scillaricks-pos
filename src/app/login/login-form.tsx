'use client'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { api, errorText } from '@/lib/client'
import { Keypad, Spinner } from '@/components/ui'

const LAST_USER = 'sc_last_user'

export function LoginForm() {
  const params = useSearchParams()
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pinRef = useRef<HTMLInputElement>(null)

  const notice = params.get('locked')
    ? 'Locked after a few quiet minutes. Enter your PIN to carry on.'
    : params.get('expired') ? 'Your session ended. Please sign in again.' : null

  useEffect(() => {
    const last = localStorage.getItem(LAST_USER)
    if (last) { setUsername(last); pinRef.current?.focus() }
  }, [])

  async function submit(e?: React.FormEvent) {
    e?.preventDefault()
    if (busy || !username.trim() || pin.length < 4) return
    setBusy(true); setError(null)
    try {
      await api('/api/auth/login', { body: { username: username.trim(), pin } })
      localStorage.setItem(LAST_USER, username.trim().toLowerCase())
      const next = params.get('next')
      // only same-site paths: never follow an off-site redirect
      window.location.href = next && /^\/(?!\/)/.test(next) ? next : '/sell'
    } catch (err) {
      setError(errorText(err)); setPin(''); setBusy(false)
    }
  }

  function key(k: string) {
    setError(null)
    setPin(p => (k === '⌫' ? p.slice(0, -1) : p.length < 8 ? p + k : p))
  }

  return (
    <form onSubmit={submit} className="anim-rise rounded-2xl border border-white/10 bg-ink-900/80 p-5 backdrop-blur-sm" autoComplete="off">
      {notice && !error && <p className="mb-4 rounded-lg bg-gold/15 px-3 py-2.5 text-[13.5px] text-gold-200">{notice}</p>}

      <label className="mb-1.5 block text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-300" htmlFor="u">Username</label>
      <input id="u" value={username} onChange={e => setUsername(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        autoComplete="username" placeholder="e.g. scillarick"
        className="h-12 w-full rounded-xl border border-white/15 bg-ink-950 px-3.5 text-[16px] text-ivory placeholder:text-ink-500 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/30" />

      <label className="mb-1.5 mt-4 block text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-300" htmlFor="p">PIN</label>
      <input id="p" ref={pinRef} value={pin} type="password" inputMode="numeric" maxLength={8} autoComplete="current-password"
        onChange={e => { setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); setError(null) }}
        placeholder="••••"
        className="h-12 w-full rounded-xl border border-white/15 bg-ink-950 px-3.5 text-center text-[22px] tracking-[0.5em] text-ivory placeholder:text-ink-500 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/30" />

      <div className="mt-3 [&_button]:border-white/10 [&_button]:bg-ink-800 [&_button]:text-ivory [&_button:active]:bg-ink-700">
        <Keypad onKey={key} />
      </div>

      <p role="alert" className="mt-3 min-h-[20px] text-center text-[13.5px] font-medium text-[#F0A79E]">{error}</p>

      <button type="submit" disabled={busy || !username.trim() || pin.length < 4} className="btn-gold mt-2 w-full">
        {busy ? <Spinner /> : 'Sign in'}
      </button>
    </form>
  )
}
