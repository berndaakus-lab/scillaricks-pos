'use client'
import { useEffect, useRef, useState } from 'react'
import { Field, Modal, Spinner } from './ui'
import type { SalePayload } from './pay-modals'
import { api, errorText, newRef, todayStr } from '@/lib/client'
import { ghs, round2 } from '@/lib/money'
import { normalizePhone } from '@/lib/phone'
import type { Receipt } from '@/lib/types'

export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** "Pay later": who is taking it, anything paid now, and when the rest is due. */
export function CreditModal({ open, total, payload, creditDays, needsPin, defaultPhone, defaultName, onClose, onDone }: {
  open: boolean; total: number; payload: SalePayload; creditDays: number; needsPin: boolean
  defaultPhone: string; defaultName: string; onClose: () => void; onDone: (r: Receipt) => void
}) {
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [deposit, setDeposit] = useState('')
  const [due, setDue] = useState('')
  const [pin, setPin] = useState('')
  const [known, setKnown] = useState<{ name: string | null; owes: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef(newRef())

  useEffect(() => {
    if (!open) return
    setPhone(defaultPhone); setName(defaultName); setDeposit(''); setDue(addDays(todayStr(), creditDays))
    setPin(''); setKnown(null); setError(null); setBusy(false); ref.current = newRef()
  }, [open, defaultPhone, defaultName, creditDays])

  const clean = normalizePhone(phone)

  // Recognise a returning customer and warn if they already owe.
  useEffect(() => {
    setKnown(null)
    if (!open || !clean) return
    let alive = true
    api<{ customer: { name: string | null; owes: number } | null }>(`/api/customers/lookup?phone=${clean}`)
      .then(r => {
        if (!alive) return
        setKnown(r.customer)
        if (r.customer?.name) setName(n => n || r.customer!.name!)
      })
      .catch(() => { /* the lookup is only a convenience */ })
    return () => { alive = false }
  }, [open, clean])

  const paidNow = Number(deposit) || 0
  const owes = round2(total - paidNow)
  const ready = !!clean && !!name.trim() && !!due && paidNow >= 0 && paidNow < total && (!needsPin || pin.length >= 4)

  async function save() {
    if (!ready || busy) return
    setBusy(true); setError(null)
    try {
      const { sale } = await api<{ sale: Receipt }>('/api/sales/credit', {
        body: {
          client_ref: ref.current, items: payload.items, discount: payload.discount,
          customer: { phone: clean, name: name.trim() }, deposit: paidNow, due_date: due,
          manager_pin: needsPin ? pin : undefined,
        },
      })
      onDone(sale)
    } catch (e) { setError(errorText(e)); setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Pay later" dismissable={!busy}
      footer={
        <button onClick={save} disabled={!ready || busy} className="btn-primary h-14 w-full text-[16px]">
          {busy ? <Spinner /> : `Sell on credit · owes ${ghs(Math.max(owes, 0))}`}
        </button>
      }>
      <div className="space-y-4">
        <Field label="Customer's phone">
          <input className="input" inputMode="tel" value={phone} onChange={e => { setPhone(e.target.value); setError(null) }} placeholder="024 123 4567" autoFocus={!defaultPhone} />
        </Field>
        {known && known.owes > 0 && (
          <p className="rounded-lg bg-[#FBEBD0] px-3 py-2.5 text-[14px] font-medium text-[#8A540C]">
            {known.name ?? 'This customer'} already owes {ghs(known.owes)}. After this sale: {ghs(round2(known.owes + Math.max(owes, 0)))}.
          </p>
        )}
        <Field label="Customer's name"><input className="input" value={name} onChange={e => setName(e.target.value)} /></Field>
        <Field label="Cash paid now (GH₵)" hint={paidNow >= total ? 'That is the whole amount: use the Cash button instead.' : 'Leave empty if they pay nothing today.'}>
          <input className="input" inputMode="decimal" value={deposit} onChange={e => setDeposit(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.00" />
        </Field>
        <div>
          <span className="label">Pay the rest by</span>
          <div className="mb-2 flex flex-wrap gap-2">
            {([['1 week', 7], ['2 weeks', 14], ['1 month', 30]] as const).map(([t, n]) => (
              <button key={n} type="button" className="chip h-9 text-[13px]" data-on={due === addDays(todayStr(), n)} onClick={() => setDue(addDays(todayStr(), n))}>{t}</button>
            ))}
          </div>
          <input type="date" className="input" value={due} min={todayStr()} max={addDays(todayStr(), 365)} onChange={e => setDue(e.target.value)} aria-label="Pay by date" />
        </div>
        {needsPin && (
          <Field label="Manager or owner PIN" hint="Selling on credit needs their permission.">
            <input className="input" type="password" inputMode="numeric" maxLength={8} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
          </Field>
        )}
        <dl className="rounded-xl bg-paper-2 px-4 py-3 text-[14.5px]">
          <div className="flex justify-between"><dt className="text-ink-500">Sale total</dt><dd className="font-semibold">{ghs(total)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-500">Paid now</dt><dd className="font-semibold">{ghs(paidNow)}</dd></div>
        </dl>
        {error && <p role="alert" className="rounded-lg bg-[#FBEAE7] px-3 py-2.5 text-[14px] font-medium text-bad">{error}</p>}
      </div>
    </Modal>
  )
}
