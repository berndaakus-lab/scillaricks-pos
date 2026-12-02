'use client'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react'

// ── Toasts ───────────────────────────────────────────────────────────────
type Toast = { id: number; text: string; tone: 'ok' | 'bad' | 'info' }
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const seq = useRef(0)
  const push = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = ++seq.current
    setItems(l => [...l.slice(-2), { id, text, tone }])
    setTimeout(() => setItems(l => l.filter(t => t.id !== id)), tone === 'bad' ? 6000 : 3200)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {items.map(t => (
          <div key={t.id} role="status"
            className={`anim-rise pointer-events-auto flex max-w-md items-start gap-2.5 rounded-xl px-4 py-3 text-[14.5px] font-medium shadow-lift
              ${t.tone === 'bad' ? 'bg-bad text-white' : t.tone === 'ok' ? 'bg-cash text-white' : 'bg-ink text-ivory'}`}>
            {t.tone === 'bad' ? <AlertTriangle size={18} className="mt-0.5 shrink-0" /> : t.tone === 'ok' ? <CheckCircle2 size={18} className="mt-0.5 shrink-0" /> : null}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

// ── Modal: a sheet from the bottom on phones, a centred panel on tablets ──
export function Modal({ open, onClose, title, children, wide, footer, dismissable = true }: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode
  wide?: boolean; footer?: ReactNode; dismissable?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && dismissable) onClose() }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open, onClose, dismissable])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <div className="anim-fade absolute inset-0 bg-ink-950/60" onClick={dismissable ? onClose : undefined} />
      <div className={`anim-rise relative flex max-h-[94dvh] w-full flex-col rounded-t-2xl bg-ivory shadow-sheet sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
        {title !== undefined && (
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 className="font-display text-[24px] font-semibold leading-none">{title}</h2>
            {dismissable && (
              <button onClick={onClose} aria-label="Close" className="-mr-2 grid h-10 w-10 place-items-center rounded-full text-ink-500 hover:bg-paper-2">
                <X size={20} />
              </button>
            )}
          </div>
        )}
        <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="border-t border-line px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  )
}

/**
 * A big figure in the display serif that shrinks on phones as the amount gets longer, so
 * GH₵128,450.00 still fits a half-width card. Tablets and laptops use one comfortable size.
 */
export function BigNumber({ value, className = '', tabletSize, hero }: { value: string; className?: string; tabletSize?: string; hero?: boolean }) {
  const n = value.length
  const phone = hero
    ? (n <= 9 ? 'text-[40px]' : n <= 11 ? 'text-[35px]' : n <= 13 ? 'text-[30px]' : 'text-[25px]')
    : (n <= 8 ? 'text-[28px]' : n <= 11 ? 'text-[24px]' : n <= 13 ? 'text-[21px]' : 'text-[18px]')
  tabletSize ??= hero ? 'sm:text-[44px]' : 'sm:text-[32px]'
  return <p className={`font-display font-semibold leading-none ${phone} ${tabletSize} ${className}`}>{value}</p>
}

export const Spinner = ({ size = 18 }: { size?: number }) => <Loader2 size={size} className="animate-spin" aria-label="Loading" />

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[12.5px] text-ink-400">{hint}</span>}
    </label>
  )
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'ok' | 'warn' | 'bad' | 'gold'; children: ReactNode }) {
  const tones = {
    neutral: 'bg-paper-2 text-ink-600', ok: 'bg-cash-soft text-cash', warn: 'bg-[#FBEBD0] text-[#8A540C]',
    bad: 'bg-[#F6DAD5] text-bad', gold: 'bg-gold-100 text-gold-800',
  }
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-semibold ${tones[tone]}`}>{children}</span>
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="font-display text-[22px] font-semibold text-ink-600">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-sm text-[14.5px] text-ink-400">{children}</div>}
    </div>
  )
}

export function ErrorBox({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-bad/30 bg-[#FBEAE7] px-4 py-3 text-[14.5px] text-bad">
      <span>{children}</span>
      {onRetry && <button onClick={onRetry} className="font-semibold underline underline-offset-2">Try again</button>}
    </div>
  )
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-[30px] font-semibold leading-none tracking-tight sm:text-[34px]">{title}</h1>
        {sub && <p className="mt-1.5 text-[14px] leading-snug text-ink-400 sm:mt-2 sm:text-[14.5px]">{sub}</p>}
      </div>
      {actions && <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&>.btn-gold]:w-full sm:[&>.btn-gold]:w-auto">{actions}</div>}
    </div>
  )
}

/** Big on-screen number pad, for PINs and cash amounts on a tablet. */
export function Keypad({ onKey, decimal }: { onKey: (k: string) => void; decimal?: boolean }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', decimal ? '.' : '', '0', '⌫']
  return (
    <div className="grid grid-cols-3 gap-2">
      {keys.map((k, i) => k === '' ? <span key={i} /> : (
        <button key={i} type="button" onClick={() => onKey(k)} aria-label={k === '⌫' ? 'Delete' : k}
          className="h-[52px] rounded-xl border border-line-strong bg-ivory text-[22px] font-medium text-ink transition active:scale-95 active:bg-paper-2 sm:h-14 [@media(max-height:680px)]:h-11">
          {k}
        </button>
      ))}
    </div>
  )
}
