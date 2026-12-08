'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, MessageCircle, Printer, Smartphone } from 'lucide-react'
import { Field, Keypad, Modal, Spinner } from './ui'
import { usePrintReceipt, whatsappLink } from './receipt'
import { api, errorText, fmtDate, newRef } from '@/lib/client'
import { ghs, round2 } from '@/lib/money'
import { detectNetwork, NETWORK_LABEL, normalizePhone } from '@/lib/phone'
import type { Receipt } from '@/lib/types'

/** What the till sends to the server for either payment method. */
export type SalePayload = {
  items: { variant_id: string; qty: number }[]
  discount: number
  customer?: { phone?: string; name?: string; opt_in: boolean }
}

// ───────────────────────────── CASH ─────────────────────────────

/** Whole-cedi note suggestions above the total: exact, then the next round amounts. */
function quickAmounts(total: number): number[] {
  const out = new Set<number>([total])
  for (const step of [10, 20, 50, 100, 200, 500]) {
    const v = Math.ceil(total / step) * step
    if (v > total) out.add(v)
  }
  return [...out].sort((a, b) => a - b).slice(0, 4)
}

export function CashModal({ open, total, payload, onClose, onDone }: {
  open: boolean; total: number; payload: SalePayload; onClose: () => void; onDone: (r: Receipt) => void
}) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef(newRef()) // one id per attempt: a retry after a dropped connection can never charge twice

  useEffect(() => { if (open) { setTyped(''); setError(null); setBusy(false); ref.current = newRef() } }, [open])

  const tendered = typed === '' ? 0 : Number(typed)
  const change = round2(tendered - total)
  const enough = tendered >= total

  const key = useCallback((k: string) => {
    setError(null)
    setTyped(t => {
      if (k === '⌫') return t.slice(0, -1)
      if (k === '.') return t.includes('.') ? t : (t === '' ? '0.' : t + '.')
      if (t.includes('.') && t.split('.')[1].length >= 2) return t
      if (t.length >= 9) return t
      return t === '0' ? k : t + k
    })
  }, [])

  // physical keyboard works too (USB keyboard on a laptop)
  useEffect(() => {
    if (!open) return
    const on = (e: KeyboardEvent) => {
      if (/^[0-9.]$/.test(e.key)) key(e.key)
      else if (e.key === 'Backspace') key('⌫')
      else if (e.key === 'Enter' && enough && !busy) { e.preventDefault(); pay() }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })

  async function pay() {
    if (!enough || busy) return
    setBusy(true); setError(null)
    try {
      const { sale } = await api<{ sale: Receipt }>('/api/sales', { body: { ...payload, client_ref: ref.current, tendered } })
      onDone(sale)
    } catch (e) { setError(errorText(e)); setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Cash payment" dismissable={!busy}
      footer={
        <button onClick={pay} disabled={!enough || busy} className="btn w-full bg-cash text-white hover:bg-cash-dark h-14 text-[17px]">
          {busy ? <Spinner /> : <><Check size={20} /> Complete sale</>}
        </button>
      }>
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
        {/* one compact card: all three amounts stay visible above the keypad on a phone */}
        <div className="divide-y divide-line overflow-hidden rounded-xl border border-line-strong sm:self-start">
          <div className="flex items-baseline justify-between gap-3 bg-paper-2 px-4 py-2.5 sm:py-3.5">
            <span className="text-[13px] font-medium text-ink-500">Total due</span>
            <span className="font-display text-[26px] font-semibold leading-none sm:text-[34px]">{ghs(total)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3 px-4 py-3 sm:py-4">
            <span className="text-[13px] font-medium text-ink-500">Cash received</span>
            <span className="font-display text-[32px] font-semibold leading-none sm:text-[40px]">{typed === '' ? <span className="text-ink-300">0.00</span> : `GH₵${typed}`}</span>
          </div>
          <div className={`flex items-baseline justify-between gap-3 px-4 py-2.5 sm:py-3.5 ${enough ? 'bg-cash-soft' : 'bg-paper-2'}`}>
            <span className="text-[13px] font-medium text-ink-500">{enough ? 'Change to give' : tendered > 0 ? 'Still to pay' : 'Change'}</span>
            <span className={`font-display text-[26px] font-semibold leading-none sm:text-[34px] ${enough ? 'text-cash' : tendered > 0 ? 'text-bad' : 'text-ink-300'}`}>
              {tendered > 0 ? ghs(Math.abs(change)) : '—'}
            </span>
          </div>
        </div>
        <div>
          <div className="mb-2 grid grid-cols-4 gap-2 sm:mb-3 sm:grid-cols-2">
            {quickAmounts(total).map(v => (
              <button key={v} onClick={() => setTyped(String(v))}
                className="h-11 min-w-0 rounded-xl border border-line-strong bg-ivory px-1 text-[13.5px] font-semibold hover:bg-paper-2 sm:h-12 sm:text-[15px]">
                {v === total ? 'Exact' : ghs(v).replace('.00', '')}
              </button>
            ))}
          </div>
          <Keypad onKey={key} decimal />
        </div>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg bg-[#FBEAE7] px-3 py-2.5 text-[14px] font-medium text-bad">{error}</p>}
    </Modal>
  )
}

// ───────────────────────────── MOMO ─────────────────────────────

type Phase = 'form' | 'waiting' | 'failed'

export type MomoState = { status: string; message?: string; requires_otp?: boolean; sale?: Receipt }

/** How to start, follow and cancel one MoMo payment. Sales and debt repayments each provide their own. */
export type MomoFlow = {
  start: (phone: string, clientRef: string) => Promise<{ id: string; message?: string; requires_otp?: boolean }>
  check: (id: string) => Promise<MomoState>
  cancel: (id: string) => Promise<MomoState>
  otp: (id: string, code: string) => Promise<{ message: string }>
}

export const saleMomoFlow = (payload: SalePayload): MomoFlow => ({
  start: async (phone, client_ref) => {
    const r = await api<{ sale_id: string; message?: string; requires_otp?: boolean }>('/api/payments/momo', { body: { ...payload, client_ref, phone } })
    return { id: r.sale_id, message: r.message, requires_otp: r.requires_otp }
  },
  check: id => api<MomoState>(`/api/payments/momo/verify?sale_id=${id}`),
  cancel: id => api<MomoState>('/api/payments/momo/verify', { body: { sale_id: id } }),
  otp: (id, code) => api<{ message: string }>('/api/payments/momo/otp', { body: { sale_id: id, otp: code } }),
})

export function MomoModal({ open, total, flow, defaultPhone, onClose, onDone }: {
  open: boolean; total: number; flow: MomoFlow; defaultPhone: string
  onClose: () => void; onDone: (s: MomoState) => void
}) {
  const [phone, setPhone] = useState('')
  const [phase, setPhase] = useState<Phase>('form')
  const [paymentId, setPaymentId] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [needsOtp, setNeedsOtp] = useState(false)
  const [otp, setOtp] = useState('')
  const [busy, setBusy] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const ref = useRef(newRef())
  const alive = useRef(false)
  // latest callbacks without restarting the poll every time the parent re-renders
  const flowRef = useRef(flow)
  const doneRef = useRef(onDone)
  flowRef.current = flow
  doneRef.current = onDone

  useEffect(() => {
    if (!open) return
    setPhone(defaultPhone); setPhase('form'); setPaymentId(null); setMessage(null); setNeedsOtp(false); setOtp('')
    setBusy(false); setElapsed(0); ref.current = newRef()
  }, [open, defaultPhone])

  const clean = normalizePhone(phone)

  // Poll Paystack (through our server) every 3 s while the customer approves on their phone.
  useEffect(() => {
    if (!open || phase !== 'waiting' || !paymentId) return
    alive.current = true
    const started = Date.now()
    const tick = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000)
    let timer: ReturnType<typeof setTimeout>

    const poll = async () => {
      try {
        const r = await flowRef.current.check(paymentId)
        if (!alive.current) return
        if (r.status === 'success') { doneRef.current(r); return }
        if (r.status === 'failed') { setMessage(r.message ?? 'The payment did not go through.'); setPhase('failed'); return }
        setNeedsOtp(!!r.requires_otp)
        if (r.message) setMessage(r.message)
      } catch (e) {
        if (alive.current) setMessage(errorText(e)) // keep polling through a blip
      }
      if (alive.current) timer = setTimeout(poll, 3000)
    }
    timer = setTimeout(poll, 2500)
    return () => { alive.current = false; clearTimeout(timer); clearInterval(tick) }
  }, [open, phase, paymentId])

  async function send() {
    if (!clean || busy) return
    setBusy(true); setMessage(null)
    try {
      const r = await flowRef.current.start(clean, ref.current)
      setPaymentId(r.id); setNeedsOtp(!!r.requires_otp); setMessage(r.message ?? null); setPhase('waiting')
    } catch (e) { setMessage(errorText(e)) } finally { setBusy(false) }
  }

  async function submitOtp() {
    if (!paymentId || otp.length < 4) return
    setBusy(true)
    try {
      const r = await flowRef.current.otp(paymentId, otp)
      setMessage(r.message); setNeedsOtp(false); setOtp('')
    } catch (e) { setMessage(errorText(e)) } finally { setBusy(false) }
  }

  async function cancel() {
    if (!paymentId) { onClose(); return }
    setBusy(true); alive.current = false
    try {
      const r = await flowRef.current.cancel(paymentId)
      if (r.status === 'success') { doneRef.current(r); return } // they paid at the last second
      onClose()
    } catch (e) { setMessage(errorText(e)); setBusy(false) }
  }

  function retry() { ref.current = newRef(); setPhase('form'); setPaymentId(null); setMessage(null); setNeedsOtp(false); setElapsed(0) }

  const network = clean ? NETWORK_LABEL[detectNetwork(clean)] : null

  return (
    <Modal open={open} onClose={onClose} title="Mobile Money" dismissable={phase !== 'waiting'}>
      <div className="rounded-xl bg-momo-soft px-4 py-3">
        <div className="label !mb-0.5">Amount to charge</div>
        <div className="font-display text-[40px] font-semibold leading-none">{ghs(total)}</div>
      </div>

      {phase === 'form' && (
        <div className="mt-5 space-y-4">
          <Field label="Customer's MoMo number" hint={network ? `${network} · a payment prompt will be sent to this phone.` : 'The number the customer pays from.'}>
            <input className="input text-[20px] tracking-wide" inputMode="tel" autoFocus value={phone} placeholder="024 123 4567"
              onChange={e => { setPhone(e.target.value); setMessage(null) }}
              onKeyDown={e => { if (e.key === 'Enter') send() }} />
          </Field>
          {message && <p role="alert" className="rounded-lg bg-[#FBEAE7] px-3 py-2.5 text-[14px] font-medium text-bad">{message}</p>}
          <button onClick={send} disabled={!clean || busy} className="btn h-14 w-full bg-momo text-ink-950 hover:bg-momo-dark text-[17px]">
            {busy ? <Spinner /> : <><Smartphone size={20} /> Send payment prompt</>}
          </button>
        </div>
      )}

      {phase === 'waiting' && (
        <div className="mt-6 text-center">
          <div className="relative mx-auto grid h-20 w-20 place-items-center">
            <span className="absolute inset-0 rounded-full bg-momo/60" style={{ animation: 'pulse-ring 1.6s ease-out infinite' }} />
            <span className="relative grid h-16 w-16 place-items-center rounded-full bg-momo text-ink-950"><Smartphone size={28} /></span>
          </div>
          <p className="mt-5 font-display text-[26px] font-semibold">Waiting for approval</p>
          <p className="mx-auto mt-1 max-w-xs text-[14.5px] text-ink-500">
            Ask the customer to check their phone and enter their MoMo PIN. {message && message !== 'Waiting for the customer to approve…' ? message : ''}
          </p>
          <p className="mt-3 text-[13px] text-ink-400">{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')} · checking automatically</p>

          {needsOtp && (
            <div className="mx-auto mt-5 max-w-xs text-left">
              <Field label="Code from the customer's SMS">
                <div className="flex gap-2">
                  <input className="input" inputMode="numeric" value={otp} onChange={e => setOtp(e.target.value.replace(/[^A-Za-z0-9]/g, ''))} />
                  <button onClick={submitOtp} disabled={busy || otp.length < 4} className="btn-primary shrink-0">Submit</button>
                </div>
              </Field>
            </div>
          )}
          <button onClick={cancel} disabled={busy} className="btn-quiet mt-7">{busy ? <Spinner /> : 'Cancel payment'}</button>
        </div>
      )}

      {phase === 'failed' && (
        <div className="mt-5">
          <p role="alert" className="rounded-lg bg-[#FBEAE7] px-3 py-3 text-[14.5px] font-medium text-bad">{message}</p>
          <div className="mt-4 flex gap-2">
            <button onClick={onClose} className="btn-quiet flex-1">Back to sale</button>
            <button onClick={retry} className="btn-primary flex-1">Try again</button>
          </div>
        </div>
      )}
    </Modal>
  )
}

// ───────────────────────────── DONE ─────────────────────────────

const AUTO_PRINT = 'sc_auto_print'

export function SaleComplete({ receipt, onNew }: { receipt: Receipt | null; onNew: () => void }) {
  const { print, slip } = usePrintReceipt()
  const [auto, setAuto] = useState(false)
  const [waPhone, setWaPhone] = useState('')
  const printed = useRef<string | null>(null)

  useEffect(() => { setAuto(localStorage.getItem(AUTO_PRINT) === '1') }, [])
  useEffect(() => {
    if (receipt && auto && printed.current !== receipt.id) { printed.current = receipt.id; print(receipt) }
  }, [receipt, auto, print])
  useEffect(() => { setWaPhone(receipt?.customer?.phone ?? '') }, [receipt])

  if (!receipt) return null
  const cash = receipt.payments.find(p => p.method === 'cash' && p.status === 'success')
  const owed = receipt.debt ? receipt.debt.amount - receipt.debt.paid_amount : 0
  const wa = normalizePhone(waPhone)

  return (
    <>
      <Modal open onClose={onNew} dismissable={false}
        footer={<button onClick={onNew} className="btn-primary h-14 w-full text-[17px]">New sale</button>}>
        <div className="text-center">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-cash text-white"><Check size={34} strokeWidth={2.4} /></span>
          <p className="mt-4 font-display text-[30px] font-semibold leading-none">Sale complete</p>
          <p className="mt-2 text-[14px] text-ink-400">Receipt {receipt.receipt_no}</p>
          <div className="mt-5 grid grid-cols-2 gap-3 text-left">
            <div className="rounded-xl bg-paper-2 px-4 py-3">
              <div className="label !mb-0.5">Total</div>
              <div className="font-display text-[28px] font-semibold leading-none">{ghs(receipt.total)}</div>
            </div>
            {receipt.debt ? (
              <div className="rounded-xl bg-[#FBEBD0] px-4 py-3">
                <div className="label !mb-0.5">To pay later</div>
                <div className="font-display text-[28px] font-semibold leading-none">{ghs(owed)}</div>
                <div className="mt-1 text-[12px] text-ink-500">by {fmtDate(receipt.debt.due_date)}</div>
              </div>
            ) : (
              <div className={`rounded-xl px-4 py-3 ${cash ? 'bg-cash-soft' : 'bg-momo-soft'}`}>
                <div className="label !mb-0.5">{cash ? 'Change given' : 'Paid by'}</div>
                <div className="font-display text-[28px] font-semibold leading-none">{cash ? ghs(cash.change_given ?? 0) : 'MoMo'}</div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={() => print(receipt)} className="btn-quiet"><Printer size={18} /> Print receipt</button>
          {wa ? (
            <a href={whatsappLink(wa, receipt)} target="_blank" rel="noopener noreferrer" className="btn-quiet"><MessageCircle size={18} /> WhatsApp</a>
          ) : (
            <button disabled className="btn-quiet"><MessageCircle size={18} /> WhatsApp</button>
          )}
        </div>
        <input value={waPhone} onChange={e => setWaPhone(e.target.value)} inputMode="tel" placeholder="Customer's WhatsApp number (optional)" className="input mt-2" />

        <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-[14px] text-ink-500">
          <input type="checkbox" checked={auto} className="h-5 w-5 accent-[#C49A3A]"
            onChange={e => { setAuto(e.target.checked); localStorage.setItem(AUTO_PRINT, e.target.checked ? '1' : '0') }} />
          Print automatically after every sale
        </label>
      </Modal>
      {slip}
    </>
  )
}
