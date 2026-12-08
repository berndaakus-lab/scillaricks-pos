'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Banknote, MessageCircle, Plus, Search, Smartphone, Undo2 } from 'lucide-react'
import { useSession } from '@/components/session-context'
import { addDays } from '@/components/credit-modal'
import { MomoModal, type MomoFlow, type MomoState } from '@/components/pay-modals'
import { Badge, BigNumber, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, useToast } from '@/components/ui'
import { api, errorText, fmtDate, newRef, todayStr, useApi } from '@/lib/client'
import { ghs, round2 } from '@/lib/money'
import { intlPhone, normalizePhone } from '@/lib/phone'
import type { DebtLine, DebtorDetail, DebtorRow, RepaymentLine } from '@/lib/types'

const daysLate = (due: string) => Math.round((Date.parse(todayStr()) - Date.parse(due)) / 86_400_000)

function DueBadge({ due }: { due: string }) {
  const late = daysLate(due)
  if (late > 0) return <Badge tone="bad">{late} day{late === 1 ? '' : 's'} late</Badge>
  if (late === 0) return <Badge tone="warn">Due today</Badge>
  return <Badge>Due {fmtDate(due)}</Badge>
}

export default function DebtorsPage() {
  const { can } = useSession()
  const { data, error, loading, reload } = useApi<{ debtors: DebtorRow[] }>('/api/debts')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const rows = data?.debtors ?? []
  const total = rows.reduce((s, r) => s + Number(r.owes), 0)
  const late = rows.filter(r => daysLate(r.oldest_due) > 0).length
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return t ? rows.filter(r => `${r.name ?? ''} ${r.phone}`.toLowerCase().includes(t)) : rows
  }, [rows, q])

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Debtors" sub="Customers who still have money to pay."
        actions={can('credit') && <button onClick={() => setAdding(true)} className="btn-gold"><Plus size={19} /> Add an old debt</button>} />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card col-span-2 px-4 py-3 sm:col-span-1"><p className="label !mb-1">Owed to you</p><BigNumber value={ghs(total)} /></div>
        <div className="card px-4 py-3"><p className="label !mb-1">People owing</p><BigNumber value={String(rows.length)} /></div>
        <div className="card px-4 py-3"><p className="label !mb-1">Late</p><BigNumber value={String(late)} className={late ? 'text-bad' : ''} /></div>
      </div>

      <div className="relative mb-3">
        <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name or phone" aria-label="Search debtors" className="input pl-11" />
      </div>

      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      <div className="card overflow-hidden">
        {loading && !data ? <div className="grid place-items-center py-16 text-ink-400"><Spinner size={26} /></div>
          : shown.length === 0 ? <Empty title={rows.length ? 'Nothing matches' : 'Nobody owes you'}>{rows.length ? 'Try another name or number.' : 'Credit sales show here. Use "Pay later" on the till.'}</Empty>
          : (
            <ul className="divide-y divide-line">
              {shown.map(r => (
                <li key={r.customer_id}>
                  <button onClick={() => setOpen(r.customer_id)} className="block w-full px-4 py-3.5 text-left hover:bg-paper active:bg-paper">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="min-w-0 truncate text-[16px] font-semibold">{r.name ?? r.phone}</p>
                      <p className="shrink-0 text-[17px] font-semibold">{ghs(r.owes)}</p>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] text-ink-400">{r.phone}</span>
                      <DueBadge due={r.oldest_due} />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>

      <Account customerId={open} onClose={() => setOpen(null)} onChanged={reload} />
      <OldDebt open={adding} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload() }} />
    </div>
  )
}

// ───────────────────────── one person's account ─────────────────────────

function Account({ customerId, onClose, onChanged }: { customerId: string | null; onClose: () => void; onChanged: () => void }) {
  const { can, shop } = useSession()
  const toast = useToast()
  const { data, error, reload, setData } = useApi<DebtorDetail>(customerId ? `/api/debts/customer/${customerId}` : null)
  const [paying, setPaying] = useState(false)
  const [amount, setAmount] = useState('')
  const [momo, setMomo] = useState(false)
  const [ask, setAsk] = useState<{ kind: 'undo' | 'writeoff'; id: string; text: string } | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const ref = useRef(newRef())

  useEffect(() => { setData(null); setPaying(false); setMomo(false); setAsk(null); setErr(null) }, [customerId, setData])

  const person = data && data.customer.id === customerId ? data : null
  const value = Number(amount) || 0
  const valid = !!person && value > 0 && value <= person.owes

  function startPaying() {
    setAmount(String(person!.owes)); setErr(null); ref.current = newRef(); setPaying(true)
  }
  async function refresh(message: string) {
    toast(message, 'ok'); setPaying(false); setMomo(false); setAsk(null); setReason(''); await reload(); onChanged()
  }

  async function payCash() {
    setBusy(true); setErr(null)
    try {
      await api('/api/debts/repayments', { body: { client_ref: ref.current, customer_id: customerId, amount: value, method: 'cash' } })
      await refresh(`${ghs(value)} cash recorded.`)
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  const flow: MomoFlow = {
    start: async (phone, client_ref) => api<{ id: string; message?: string; requires_otp?: boolean }>('/api/debts/repayments', {
      body: { client_ref, customer_id: customerId, amount: value, method: 'momo', phone },
    }),
    check: id => api<MomoState>(`/api/debts/repayments/verify?id=${id}`),
    cancel: id => api<MomoState>('/api/debts/repayments/verify', { body: { id } }),
    otp: (id, otp) => api<{ message: string }>('/api/debts/repayments/otp', { body: { id, otp } }),
  }

  async function confirmAsk() {
    if (!ask) return
    setBusy(true); setErr(null)
    try {
      await api(ask.kind === 'undo' ? `/api/debts/repayments/${ask.id}/reverse` : `/api/debts/${ask.id}/write-off`, { body: { reason } })
      await refresh(ask.kind === 'undo' ? 'Payment undone.' : 'Debt written off.')
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  const phone = person ? normalizePhone(person.customer.phone) : null
  const earliest = person?.debts.filter(d => d.status === 'open').map(d => d.due_date).sort()[0]
  const reminder = person && phone && person.owes > 0
    ? `https://wa.me/${intlPhone(phone)}?text=${encodeURIComponent(
        `Hello ${person.customer.name ?? ''}, this is ${shop.shop_name}. A friendly reminder that your balance is ${ghs(person.owes)}${earliest ? ` (due ${fmtDate(earliest)})` : ''}. Thank you.`)}`
    : null

  return (
    <>
      <Modal open={!!customerId && !momo} onClose={onClose} title={person?.customer.name ?? 'Account'}>
        {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
        {!person && !error && <div className="grid place-items-center py-10 text-ink-400"><Spinner size={26} /></div>}

        {person && !paying && !ask && (
          <>
            <div className="rounded-xl bg-paper-2 px-4 py-3">
              <p className="text-[13px] text-ink-500">{person.customer.phone} · owes</p>
              <p className="font-display text-[36px] font-semibold leading-none">{ghs(person.owes)}</p>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={startPaying} disabled={person.owes <= 0} className="btn-primary whitespace-nowrap px-2"><Banknote size={18} /> Take payment</button>
              {reminder ? <a href={reminder} target="_blank" rel="noopener noreferrer" className="btn-quiet"><MessageCircle size={18} /> Remind</a>
                : <button disabled className="btn-quiet"><MessageCircle size={18} /> Remind</button>}
            </div>

            <h3 className="mb-2 mt-6 font-display text-[22px] font-semibold">What they took</h3>
            <ul className="space-y-2">
              {person.debts.map(d => <DebtCard key={d.id} d={d} canWriteOff={can('settings')}
                onWriteOff={() => { setReason(''); setErr(null); setAsk({ kind: 'writeoff', id: d.id, text: `Write off ${ghs(d.amount - d.paid_amount)}? You will no longer ask for this money.` }) }} />)}
            </ul>

            <h3 className="mb-1 mt-6 font-display text-[22px] font-semibold">Payments</h3>
            {person.repayments.length === 0 ? <p className="text-[14px] text-ink-400">Nothing paid yet.</p> : (
              <ul className="divide-y divide-line">
                {person.repayments.map(r => <PaymentRow key={r.id} r={r} canUndo={can('credit') && r.method === 'cash' && r.status === 'success'}
                  onUndo={() => { setReason(''); setErr(null); setAsk({ kind: 'undo', id: r.id, text: `Undo the cash payment of ${ghs(r.amount)}? They will owe it again.` }) }} />)}
              </ul>
            )}
          </>
        )}

        {person && paying && (
          <div className="space-y-4">
            <Field label="How much are they paying? (GH₵)" hint={`They owe ${ghs(person.owes)}. A part payment is fine.`}>
              <input className="input text-[22px]" inputMode="decimal" autoFocus value={amount} onChange={e => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); ref.current = newRef() }} />
            </Field>
            {valid && <p className="text-[14px] text-ink-500">After this they will owe <b>{ghs(round2(person.owes - value))}</b>.</p>}
            {!valid && amount !== '' && <p className="text-[14px] font-medium text-bad">Enter an amount up to {ghs(person.owes)}.</p>}
            {err && <p role="alert" className="text-[14px] font-medium text-bad">{err}</p>}
            <div className="grid grid-cols-2 gap-3">
              <button onClick={payCash} disabled={!valid || busy} className="btn h-16 flex-col gap-0.5 rounded-2xl bg-cash text-[16px] text-white hover:bg-cash-dark">{busy ? <Spinner /> : <><Banknote size={22} /> Cash</>}</button>
              <button onClick={() => setMomo(true)} disabled={!valid || busy} className="btn h-16 flex-col gap-0.5 rounded-2xl bg-momo text-[16px] text-ink-950 hover:bg-momo-dark"><Smartphone size={22} /> MoMo</button>
            </div>
            <button onClick={() => setPaying(false)} className="btn-quiet w-full">Back</button>
          </div>
        )}

        {person && ask && (
          <div className="space-y-4">
            <p className="text-[15px]">{ask.text}</p>
            <Field label="Reason"><input className="input" value={reason} onChange={e => setReason(e.target.value)} autoFocus /></Field>
            {err && <p role="alert" className="text-[14px] font-medium text-bad">{err}</p>}
            <div className="flex gap-2">
              <button onClick={() => setAsk(null)} className="btn-quiet flex-1">Keep it</button>
              <button onClick={confirmAsk} disabled={busy || reason.trim().length < 3} className="btn-danger flex-1">{busy ? <Spinner /> : ask.kind === 'undo' ? 'Undo payment' : 'Write off'}</button>
            </div>
          </div>
        )}
      </Modal>

      <MomoModal open={momo} total={value} flow={flow} defaultPhone={person?.customer.phone ?? ''}
        onClose={() => { setMomo(false); ref.current = newRef(); reload(); onChanged() }}
        onDone={() => { ref.current = newRef(); refresh(`${ghs(value)} MoMo received.`) }} />
    </>
  )
}

function DebtCard({ d, canWriteOff, onWriteOff }: { d: DebtLine; canWriteOff: boolean; onWriteOff: () => void }) {
  const left = d.amount - d.paid_amount
  return (
    <li className={`rounded-xl border border-line px-3.5 py-3 ${d.status === 'open' ? '' : 'opacity-60'}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-[14.5px] font-semibold">{d.sale?.receipt_no ?? 'Old debt'}</p>
        <p className="shrink-0 text-[15px] font-semibold">{ghs(d.status === 'open' ? left : d.amount)}</p>
      </div>
      <p className="mt-0.5 text-[13px] leading-snug text-ink-500">
        {d.sale ? d.sale.items.map(i => `${i.qty}× ${i.product_name} ${i.size_label}`).join(', ') : d.note ?? 'Owed before the till'}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-400">
        {d.status === 'open' ? <DueBadge due={d.due_date} /> : <Badge tone={d.status === 'settled' ? 'ok' : 'neutral'}>{d.status === 'settled' ? 'Paid off' : 'Written off'}</Badge>}
        <span>Taken {fmtDate(d.created_at)}{d.paid_amount > 0 && d.status === 'open' ? ` · ${ghs(d.paid_amount)} of ${ghs(d.amount)} paid` : ''}</span>
        {canWriteOff && d.status === 'open' && <button onClick={onWriteOff} className="ml-auto h-8 px-1 font-medium text-ink-400 underline underline-offset-2 hover:text-bad">Write off</button>}
      </div>
    </li>
  )
}

function PaymentRow({ r, canUndo, onUndo }: { r: RepaymentLine; canUndo: boolean; onUndo: () => void }) {
  const undone = r.status === 'reversed'
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className={`text-[14.5px] font-semibold ${undone ? 'text-ink-300 line-through' : ''}`}>{ghs(r.amount)} {r.method === 'cash' ? 'cash' : 'MoMo'}</p>
        <p className="text-[12.5px] leading-snug text-ink-400">{fmtDate(r.created_at)}{r.received_by ? ` · ${r.received_by.name}` : ''}{undone ? ` · undone: ${r.reverse_reason}` : ''}</p>
      </div>
      {canUndo && <button onClick={onUndo} className="btn-quiet btn-sm shrink-0"><Undo2 size={15} /> Undo</button>}
    </li>
  )
}

// ───────────────────────── money owed from before ─────────────────────────

function OldDebt({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [amount, setAmount] = useState('')
  const [due, setDue] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => { if (open) { setName(''); setPhone(''); setAmount(''); setDue(addDays(todayStr(), 14)); setNote(''); setErr(null) } }, [open])

  async function save() {
    setBusy(true); setErr(null)
    try {
      await api('/api/debts', { body: { name, phone, amount: Number(amount), due_date: due, note: note || undefined } })
      toast('Added.', 'ok'); onDone()
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Add an old debt"
      footer={<button onClick={save} disabled={busy || !name.trim() || !normalizePhone(phone) || !(Number(amount) > 0) || !due} className="btn-primary w-full">{busy ? <Spinner /> : 'Add debt'}</button>}>
      <div className="space-y-4">
        <p className="text-[13.5px] text-ink-400">For money someone already owed before you started using the till. It does not change your stock.</p>
        <Field label="Name"><input className="input" value={name} onChange={e => setName(e.target.value)} /></Field>
        <Field label="Phone"><input className="input" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="024 123 4567" /></Field>
        <Field label="Amount owed (GH₵)"><input className="input" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
        <Field label="Pay by"><input type="date" className="input" value={due} onChange={e => setDue(e.target.value)} /></Field>
        <Field label="Note (optional)"><input className="input" value={note} onChange={e => setNote(e.target.value)} placeholder="What it was for" /></Field>
        {err && <p role="alert" className="text-[14px] font-medium text-bad">{err}</p>}
      </div>
    </Modal>
  )
}
