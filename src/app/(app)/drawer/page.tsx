'use client'
import { useState } from 'react'
import { Lock, LockOpen } from 'lucide-react'
import { ErrorBox, Field, PageHeader, Spinner, useToast } from '@/components/ui'
import { api, errorText, fmtDateTime, useApi } from '@/lib/client'
import { ghs } from '@/lib/money'
import type { ShiftState } from '@/lib/types'

// The cash drawer: count in what is in the drawer when you start, count it again when you finish.
// The system works out what should be there (float + cash sales) and shows any difference.
export default function DrawerPage() {
  const toast = useToast()
  const { data, error, reload, setData } = useApi<ShiftState>('/api/shifts')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function act(body: object, ok: string) {
    setBusy(true); setErr(null)
    try { setData(await api<ShiftState>('/api/shifts', { body })); setAmount(''); setNote(''); toast(ok, 'ok') }
    catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  const s = data?.shift
  const counted = amount === '' ? null : Number(amount)
  const diff = s && counted != null ? counted - data.expected_cash : null

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Cash drawer" sub="Count the cash when you start and when you finish. The difference shows if money is missing." />
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {!data && !error && <div className="grid place-items-center py-20 text-ink-400"><Spinner size={26} /></div>}

      {data && !s && (
        <div className="card p-5">
          <div className="mb-4 flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-full bg-paper-2"><LockOpen size={20} /></span>
            <div><p className="font-display text-[24px] font-semibold leading-none">Start your day</p><p className="mt-1 text-[14px] text-ink-400">Count the cash already in the drawer.</p></div></div>
          <Field label="Opening cash (GH₵)"><input className="input text-[22px]" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.00" /></Field>
          {err && <p role="alert" className="mt-3 text-[14px] font-medium text-bad">{err}</p>}
          <button onClick={() => act({ action: 'open', opening_float: Number(amount || 0) }, 'Drawer opened.')} disabled={busy} className="btn-primary mt-4 w-full">{busy ? <Spinner /> : 'Open drawer'}</button>
          {data.last_closed && (
            <p className="mt-5 border-t border-line pt-4 text-[13.5px] text-ink-500">
              Last closed {fmtDateTime(data.last_closed.closed_at)}: counted {ghs(data.last_closed.counted_cash)}, expected {ghs(data.last_closed.expected_cash)}
              {data.last_closed.variance !== 0 && <b className={data.last_closed.variance < 0 ? 'text-bad' : 'text-warn'}> ({data.last_closed.variance > 0 ? '+' : ''}{ghs(data.last_closed.variance)})</b>}.
            </p>
          )}
        </div>
      )}

      {data && s && (
        <div className="card p-5">
          <div className="mb-4 flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-full bg-cash-soft text-cash"><Lock size={20} /></span>
            <div><p className="font-display text-[24px] font-semibold leading-none">Drawer is open</p><p className="mt-1 text-[14px] text-ink-400">Since {fmtDateTime(s.opened_at)}</p></div></div>
          <dl className="divide-y divide-line rounded-xl border border-line text-[15px]">
            <div className="flex justify-between px-4 py-3"><dt className="text-ink-500">Opening cash</dt><dd className="font-semibold">{ghs(s.opening_float)}</dd></div>
            <div className="flex justify-between px-4 py-3"><dt className="text-ink-500">Cash taken since (sales and debts)</dt><dd className="font-semibold">{ghs(data.cash_sales)}</dd></div>
            <div className="flex justify-between bg-paper px-4 py-3"><dt className="font-semibold">Should be in the drawer</dt><dd className="font-display text-[24px] font-semibold leading-none">{ghs(data.expected_cash)}</dd></div>
          </dl>
          <p className="mt-2 text-[12.5px] text-ink-400">Mobile Money is not counted here, it goes straight to your account.</p>

          <div className="mt-5 space-y-3">
            <Field label="Cash counted now (GH₵)"><input className="input text-[22px]" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.00" /></Field>
            {diff != null && (
              <p className={`rounded-lg px-3 py-2.5 text-[14.5px] font-medium ${diff === 0 ? 'bg-cash-soft text-cash' : 'bg-[#FBEBD0] text-[#8A540C]'}`}>
                {diff === 0 ? 'Exactly right.' : diff > 0 ? `${ghs(diff)} more than expected.` : `${ghs(-diff)} short.`}
              </p>
            )}
            <Field label="Note (optional)"><input className="input" value={note} onChange={e => setNote(e.target.value)} placeholder="Anything to explain a difference" /></Field>
            {err && <p role="alert" className="text-[14px] font-medium text-bad">{err}</p>}
            <button onClick={() => act({ action: 'close', counted_cash: Number(amount), note: note || undefined }, 'Drawer closed.')} disabled={busy || amount === ''} className="btn-primary w-full">{busy ? <Spinner /> : 'Close drawer'}</button>
          </div>
        </div>
      )}
    </div>
  )
}
