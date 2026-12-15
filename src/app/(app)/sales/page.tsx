'use client'
import { useEffect, useState } from 'react'
import { Ban, MessageCircle, Printer, Search } from 'lucide-react'
import { useSession } from '@/components/session-context'
import { usePrintReceipt, whatsappLink } from '@/components/receipt'
import { Badge, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, useToast } from '@/components/ui'
import { api, errorText, fmtDate, fmtDateTime, fmtTime, todayStr, useApi } from '@/lib/client'
import { ghs } from '@/lib/money'
import { maskPhone, normalizePhone } from '@/lib/phone'
import type { Receipt, SaleRow } from '@/lib/types'

const itemCount = (s: SaleRow) => s.items.reduce((a, i) => a + i.qty, 0)

export default function SalesPage() {
  const { can } = useSession()
  const all = can('sales:all')
  const [date, setDate] = useState(todayStr())
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => { const t = setTimeout(() => setTerm(q), 300); return () => clearTimeout(t) }, [q])
  const { data, error, loading, reload } = useApi<{ sales: SaleRow[] }>(`/api/sales?date=${date}&q=${encodeURIComponent(term)}`)

  const sales = data?.sales ?? []
  const paid = sales.filter(s => s.status === 'paid')
  const sum = paid.reduce((a, s) => a + Number(s.total), 0)

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Sales" sub={all ? 'Every sale, any day.' : "Your sales from today."}
        actions={all && <input type="date" value={date} max={todayStr()} onChange={e => e.target.value && setDate(e.target.value)} aria-label="Day" className="input h-11 w-auto" />} />

      <div className="relative mb-4">
        <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find by receipt number or customer phone" className="input pl-11" aria-label="Search sales" />
      </div>

      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-3 text-[14px] text-ink-500">
          <span>{paid.length} sale{paid.length === 1 ? '' : 's'}</span>
          <span className="font-semibold text-ink">{ghs(sum)}</span>
        </div>
        {loading && !data ? <div className="grid place-items-center py-16 text-ink-400"><Spinner size={26} /></div>
          : sales.length === 0 ? <Empty title="No sales found">Nothing was sold on this day{term ? ' matching that search' : ''}.</Empty>
          : (
            <ul className="divide-y divide-line">
              {sales.map(s => {
                const methods = [...new Set(s.payments.filter(p => p.status === 'success').map(p => p.method))]
                return (
                  <li key={s.id}>
                    <button onClick={() => setOpen(s.id)} className="block w-full px-4 py-3.5 text-left hover:bg-paper active:bg-paper">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="min-w-0 truncate text-[15px] font-semibold">{s.receipt_no}</p>
                        <p className={`shrink-0 text-[16px] font-semibold ${s.status === 'voided' ? 'text-ink-300 line-through' : ''}`}>{ghs(s.total)}</p>
                      </div>
                      <p className="mt-0.5 text-[13px] leading-snug text-ink-400">
                        {fmtTime(s.paid_at ?? s.created_at)} · {itemCount(s)} item{itemCount(s) === 1 ? '' : 's'}
                        {s.cashier ? ` · ${s.cashier.name}` : ''}{s.customer ? ` · ${s.customer.name ?? maskPhone(s.customer.phone)}` : ''}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {methods.map(m => <Badge key={m} tone={m === 'cash' ? 'ok' : 'gold'}>{m === 'cash' ? 'Cash' : 'MoMo'}</Badge>)}
                        {s.on_credit && s.status === 'paid' && <Badge tone="warn">Credit</Badge>}
                        {s.status === 'voided' && <Badge tone="bad">Voided</Badge>}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
      </div>

      <SaleDetail id={open} onClose={() => setOpen(null)} onChanged={reload} />
    </div>
  )
}

function SaleDetail({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { can } = useSession()
  const toast = useToast()
  const { print, slip } = usePrintReceipt()
  const [sale, setSale] = useState<Receipt | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [voiding, setVoiding] = useState(false)
  const [reason, setReason] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setSale(null); setErr(null); setVoiding(false); setReason(''); setPin('')
    if (!id) return
    api<{ sale: Receipt }>(`/api/sales/${id}`).then(r => setSale(r.sale)).catch(e => setErr(errorText(e)))
  }, [id])

  async function doVoid() {
    if (!sale) return
    setBusy(true); setErr(null)
    try {
      const r = await api<{ sale: Receipt }>(`/api/sales/${sale.id}/void`, { body: { reason, manager_pin: pin || undefined } })
      setSale(r.sale); setVoiding(false); toast('Sale voided. The stock was returned.', 'ok'); onChanged()
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  const wa = sale?.customer ? normalizePhone(sale.customer.phone) : null
  const momo = sale?.payments.find(p => p.method === 'momo' && p.status === 'success')

  return (
    <Modal open={!!id} onClose={onClose} title={sale?.receipt_no ?? 'Sale'}>
      {!sale && !err && <div className="grid place-items-center py-10 text-ink-400"><Spinner size={26} /></div>}
      {err && <ErrorBox>{err}</ErrorBox>}
      {sale && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-[14px] text-ink-500">
            <span>{fmtDateTime(sale.paid_at ?? sale.created_at)}</span>
            {sale.cashier && <span>· {sale.cashier.name}</span>}
            {sale.status === 'voided' && <Badge tone="bad">Voided</Badge>}
            {sale.entered_at && <span className="w-full text-[13px] text-ink-400">Entered late on {fmtDateTime(sale.entered_at)}</span>}
          </div>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {sale.items.map(i => (
              <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div><p className="text-[15px] font-semibold">{i.product_name} <span className="font-normal text-ink-500">{i.size_label}</span></p>
                  <p className="text-[13px] text-ink-400">{i.qty} × {ghs(i.unit_price)}</p></div>
                <p className="font-semibold">{ghs(i.line_total)}</p>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-1 text-[14.5px]">
            {sale.discount > 0 && <><div className="flex justify-between text-ink-500"><dt>Subtotal</dt><dd>{ghs(sale.subtotal)}</dd></div>
              <div className="flex justify-between text-cash"><dt>Discount</dt><dd>−{ghs(sale.discount)}</dd></div></>}
            <div className="flex justify-between font-display text-[26px] font-semibold"><dt>Total</dt><dd>{ghs(sale.total)}</dd></div>
            {sale.payments.filter(p => p.status === 'success').map(p => (
              <div key={p.id} className="flex justify-between text-ink-500">
                <dt>{p.method === 'cash' ? 'Cash' : <>Mobile Money{p.reference && <span className="block text-[12.5px] text-ink-400">Ref {p.reference.split('~')[0]}</span>}</>}</dt>
                <dd>{p.method === 'cash' ? `${ghs(p.tendered)} given · ${ghs(p.change_given)} change` : ghs(p.amount)}</dd>
              </div>
            ))}
          </dl>
          {sale.debt && sale.status === 'paid' && (
            <p className="mt-4 rounded-lg bg-[#FBEBD0] px-3 py-2.5 text-[14px] text-[#8A540C]">
              {sale.debt.status === 'open' ? <>Sold on credit. <b>{ghs(sale.debt.amount - sale.debt.paid_amount)}</b> still to pay by {fmtDate(sale.debt.due_date)}.</>
                : sale.debt.status === 'settled' ? 'Sold on credit and now fully paid.' : 'Sold on credit. The balance was written off.'}
            </p>
          )}
          {sale.status === 'voided' && (
            <p className="mt-4 rounded-lg bg-[#FBEAE7] px-3 py-2.5 text-[14px] text-bad">
              Voided{sale.void_reason ? `: ${sale.void_reason}` : ''}.{momo ? ' This was paid by Mobile Money: send the money back from your MoMo phone.' : ''}
            </p>
          )}

          {!voiding ? (
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button onClick={() => print(sale, true)} className="btn-quiet"><Printer size={18} /> Reprint</button>
              {wa ? <a href={whatsappLink(wa, sale)} target="_blank" rel="noopener noreferrer" className="btn-quiet"><MessageCircle size={18} /> WhatsApp</a>
                : <button disabled className="btn-quiet"><MessageCircle size={18} /> WhatsApp</button>}
              {sale.status === 'paid' && (
                <button onClick={() => setVoiding(true)} className="btn-quiet col-span-2 text-bad"><Ban size={18} /> Void this sale</button>
              )}
            </div>
          ) : (
            <div className="mt-5 space-y-3 rounded-xl border border-bad/30 bg-[#FDF3F1] p-4">
              <p className="text-[14px] text-ink-600">Voiding returns the bottles to stock and removes the sale from today&apos;s totals.</p>
              <Field label="Reason"><input className="input" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Customer changed their mind" /></Field>
              {!can('void') && (
                <Field label="Manager or owner PIN" hint="Ask a manager or the owner to type their PIN."><input className="input" type="password" inputMode="numeric" maxLength={8} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} /></Field>
              )}
              {err && <p role="alert" className="text-[14px] font-medium text-bad">{err}</p>}
              <div className="flex gap-2">
                <button onClick={() => setVoiding(false)} className="btn-quiet flex-1">Keep sale</button>
                <button onClick={doVoid} disabled={busy || reason.trim().length < 3 || (!can('void') && pin.length < 4)} className="btn-danger flex-1">{busy ? <Spinner /> : 'Void sale'}</button>
              </div>
            </div>
          )}
        </>
      )}
      {slip}
    </Modal>
  )
}
