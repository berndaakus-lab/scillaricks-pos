'use client'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Delete } from 'lucide-react'
import { api, errorText } from '@/lib/client'
import { InstallButton } from '@/components/install-app'
import { Spinner } from '@/components/ui'

const LAST_USER = 'sc_last_user'
const MAX_PIN = 8

/** One PIN digit, drawn as a small cut stone: empty outline, then filled gold. */
function Gem({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className={`h-[15px] w-[15px] transition-transform duration-150 ${filled ? 'scale-110' : 'scale-100'}`} aria-hidden>
      <path d="M8 1.2 14.8 8 8 14.8 1.2 8Z" strokeLinejoin="round"
        className={`transition-colors duration-150 ${filled ? 'fill-gold-300 stroke-gold-300' : 'fill-transparent stroke-white/25'}`} strokeWidth="1.3" />
    </svg>
  )
}

export function LoginForm() {
  const params = useSearchParams()
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shake, setShake] = useState(0)
  const pinRef = useRef<HTMLInputElement>(null)

  const notice = params.get('locked')
    ? 'The till locked after a few quiet minutes. Enter your PIN to carry on.'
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
      setError(errorText(err)); setPin(''); setBusy(false); setShake(n => n + 1)
    }
  }

  const key = (k: string) => {
    setError(null)
    setPin(p => (k === '⌫' ? p.slice(0, -1) : p.length < MAX_PIN ? p + k : p))
  }

  const slots = Math.max(4, pin.length)
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫']

  return (
    <form onSubmit={submit} autoComplete="off" className="mt-5 w-full">
      {(error || notice) && (
        <p role={error ? 'alert' : 'status'}
          className={`mb-3 rounded-lg px-3 py-2.5 text-center text-[13.5px] leading-snug ${error ? 'bg-bad/15 text-[#F2B3AB]' : 'bg-gold/10 text-gold-200'}`}>
          {error ?? notice}
        </p>
      )}

      <label htmlFor="u" className="mb-1.5 block text-[13px] text-ink-300">Username</label>
      <input id="u" value={username} onChange={e => setUsername(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        autoComplete="username" enterKeyHint="next" placeholder="e.g. scillarick"
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); pinRef.current?.focus() } }}
        className="h-12 w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-[16px] text-ivory placeholder:text-ink-500 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/25" />

      {/* PIN: stones fill as digits go in. The real input sits underneath so a USB keyboard works too;
          inputMode=none keeps the phone's own keyboard from covering the keypad. */}
      <div className="mb-1.5 mt-5 text-[13px] text-ink-300">PIN</div>
      <div onClick={() => pinRef.current?.focus()}
        className="relative flex h-12 cursor-text items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] focus-within:border-gold focus-within:ring-2 focus-within:ring-gold/25">
        <input ref={pinRef} value={pin} type="password" inputMode="none" maxLength={MAX_PIN} autoComplete="current-password" aria-label="PIN"
          onChange={e => { setPin(e.target.value.replace(/\D/g, '').slice(0, MAX_PIN)); setError(null) }}
          className="absolute inset-0 h-full w-full cursor-text opacity-0" />
        <div key={shake} aria-hidden className={`flex items-center gap-3 ${shake ? 'animate-[shake_.35s_ease]' : ''}`}>
          {Array.from({ length: slots }, (_, i) => <Gem key={i} filled={i < pin.length} />)}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {keys.map((k, i) => k === '' ? <span key={i} /> : (
          <button key={i} type="button" onClick={() => key(k)} aria-label={k === '⌫' ? 'Delete' : k}
            className="grid h-[52px] place-items-center rounded-2xl border border-white/10 bg-white/[0.03] text-[22px] font-medium text-ivory transition active:scale-95 active:border-gold/60 active:bg-gold/15 [@media(max-height:700px)]:h-11">
            {k === '⌫' ? <Delete size={21} strokeWidth={1.7} /> : k}
          </button>
        ))}
      </div>

      <button type="submit" disabled={busy || !username.trim() || pin.length < 4}
        className="btn-gold mt-4 w-full disabled:bg-white/10 disabled:text-ink-400 disabled:opacity-100">
        {busy ? <Spinner /> : 'Sign in'}
      </button>
      <InstallButton compact tone="dark" className="mt-1" />
    </form>
  )
}
