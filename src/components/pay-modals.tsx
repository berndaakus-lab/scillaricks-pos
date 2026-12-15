'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, MessageCircle, Printer } from 'lucide-react'
import { Field, Keypad, Modal, Spinner } from './ui'
import { getPaperWidth, savePaperWidth, usePrintReceipt, whatsappLink, type PaperWidth } from './receipt'
import { useSession } from './session-context'
import { api, errorText, fmtDate, newRef } from '@/lib/client'
import { ghs, round2 } from '@/lib/money'
import { normalizePhone } from '@/lib/phone'
import type { Receipt } from '@/lib/types'

/** What the till sends to the server for either payment method. */
export type SalePayload = {
  items: { variant_id: string; qty: number }[]
  discount: number
  customer?: { phone?: string; name?: string; opt_in: boolean }
  /** Owner only: "2026-12-14T18:00", the day and time (Ghana time) the sale really happened. Cash and MoMo only. */
  sale_at?: string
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

/** 0241234567 → 024 123 4567, easier to read out and type. */
const spaced = (n: string) => `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`

/**
 * The customer sends the money to the shop's own number; the cashier checks the MoMo message
 * and types its transaction ID. Nothing is recorded until "Money received".
 */
export function MomoModal({ open, total, onClose, onConfirm }: {
  open: boolean; total: number; onClose: () => void
  onConfirm: (reference: string, clientRef: string) => Promise<void>
}) {
  const { shop, can } = useSession()
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef(newRef())

  useEffect(() => { if (open) { setReference(''); setError(null); setBusy(false); ref.current = newRef() } }, [open])

  const ready = reference.replace(/\s/g, '').length >= 6
  const configured = !!(shop.momo_number || shop.momo_merchant_id)

  async function confirm() {
    if (!ready || busy) return
    setBusy(true); setError(null)
    try { await onConfirm(reference, ref.current) } catch (e) { setError(errorText(e)); setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Mobile Money" dismissable={!busy}
      footer={configured ? (
        <button onClick={confirm} disabled={!ready || busy} className="btn h-14 w-full bg-cash text-[17px] text-white hover:bg-cash-dark">
          {busy ? <Spinner /> : <><Check size={20} /> Money received</>}
        </button>
      ) : undefined}>
      {!configured ? (
        <p className="py-6 text-center text-[15px]">
          No MoMo number has been added yet.{' '}
          {can('settings') ? <>Add it in <a href="/settings" className="font-semibold text-gold-700 underline">Settings</a>.</> : 'Ask the owner to add it in Settings.'}
        </p>
      ) : (
        <>
          <div className="rounded-2xl bg-momo px-4 py-4 text-center text-ink-950">
            <p className="text-[14px] font-medium">Customer pays</p>
            <p className="font-display text-[40px] font-semibold leading-tight">{ghs(total)}</p>
            <p className="text-[14px] font-medium">to {shop.momo_network ?? 'MoMo'}</p>
            <p className="break-words text-[34px] font-bold leading-tight tracking-wide">
              {shop.momo_number ? spaced(shop.momo_number) : `Merchant ID ${shop.momo_merchant_id}`}
            </p>
            <p className="text-[15px] font-semibold">
              {shop.momo_name}{shop.momo_number && shop.momo_merchant_id ? ` · Merchant ID ${shop.momo_merchant_id}` : ''}
            </p>
          </div>
          <div className="mt-4">
            <Field label="Transaction ID" hint="From the MoMo message on your phone. Check the amount before you confirm.">
              <input className="input uppercase placeholder:normal-case" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={60}
                value={reference} placeholder="From the MoMo message"
                onChange={e => { setReference(e.target.value); setError(null) }}
                onKeyDown={e => { if (e.key === 'Enter') confirm() }} />
            </Field>
          </div>
          {error && <p role="alert" className="mt-3 rounded-lg bg-[#FBEAE7] px-3 py-2.5 text-[14px] font-medium text-bad">{error}</p>}
        </>
      )}
    </Modal>
  )
}

// ───────────────────────────── DONE ─────────────────────────────

const AUTO_PRINT = 'sc_auto_print'

export function SaleComplete({ receipt, onNew }: { receipt: Receipt | null; onNew: () => void }) {
  const { print, slip } = usePrintReceipt()
  const [auto, setAuto] = useState(false)
  const [paper, setPaper] = useState<PaperWidth>(80)
  const [waPhone, setWaPhone] = useState('')
  const printed = useRef<string | null>(null)

  useEffect(() => { setAuto(localStorage.getItem(AUTO_PRINT) === '1'); setPaper(getPaperWidth()) }, [])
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

        <div className="mt-3 flex items-center gap-2 text-[14px] text-ink-500" role="group" aria-label="Receipt paper width on this device">
          <span className="mr-1">Receipt paper</span>
          {([58, 80] as const).map(w => (
            <button key={w} type="button" className="chip" data-on={paper === w} aria-pressed={paper === w}
              onClick={() => { setPaper(w); savePaperWidth(w) }}>{w} mm</button>
          ))}
        </div>
      </Modal>
      {slip}
    </>
  )
}
