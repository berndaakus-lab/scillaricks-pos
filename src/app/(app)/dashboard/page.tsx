'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useSession } from '@/components/session-context'
import { Badge, BigNumber, Empty, ErrorBox, PageHeader, Spinner } from '@/components/ui'
import { useApi, todayStr } from '@/lib/client'
import { ghs, ghsShort } from '@/lib/money'
import type { LowStockRow, Report } from '@/lib/types'

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const RANGES = {
  today: { label: 'Today', from: () => todayStr() },
  week: { label: '7 days', from: () => addDays(todayStr(), -6) },
  month: { label: '30 days', from: () => addDays(todayStr(), -29) },
  mtd: { label: 'This month', from: () => `${todayStr().slice(0, 8)}01` },
} as const
type RangeKey = keyof typeof RANGES

export default function DashboardPage() {
  const { can } = useSession()
  const [range, setRange] = useState<RangeKey>('today')
  const from = RANGES[range].from()
  const to = todayStr()
  const { data: r, error, loading, reload } = useApi<Report>(`/api/reports/summary?from=${from}&to=${to}`)
  const low = useApi<{ low: LowStockRow[] }>('/api/reports/low-stock')

  const avg = r && r.sales_count ? r.gross / r.sales_count : 0
  const methodTotal = r?.by_method.reduce((s, m) => s + Number(m.amount), 0) ?? 0

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Reports" sub="Sales, payments and what is selling."
        actions={<>{(Object.keys(RANGES) as RangeKey[]).map(k => (
          <button key={k} className="chip" data-on={range === k} onClick={() => setRange(k)}>{RANGES[k].label}</button>))}</>} />

      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {loading && !r && <div className="grid place-items-center py-24 text-ink-400"><Spinner size={28} /></div>}

      {r && (
        <div className="space-y-5">
          <div className={`grid gap-3 ${can('profit') ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-2 lg:grid-cols-3'}`}>
            <Kpi label="Sales" value={ghs(r.gross)} sub={`${r.sales_count} sale${r.sales_count === 1 ? '' : 's'}`} big />
            <Kpi label="Average sale" value={ghs(avg)} sub={`${r.units} bottle${r.units === 1 ? '' : 's'} sold`} />
            {can('profit') && <Kpi label="Profit" value={ghs(r.profit ?? 0)} sub={r.gross ? `${Math.round(((r.profit ?? 0) / r.gross) * 100)}% margin` : 'before expenses'} tone="ok" />}
            <Kpi label="Voided" value={ghs(r.voids.total)} sub={`${r.voids.count} sale${r.voids.count === 1 ? '' : 's'}`} tone={r.voids.count ? 'bad' : undefined} />
          </div>

          {r.credit && (r.credit.owed_now > 0 || r.credit.given > 0 || r.credit.collected > 0) && (
            <section className="card min-w-0 p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-[24px] font-semibold">Credit</h2>
                <Link href="/debts" className="text-[14px] font-semibold text-gold-700 underline underline-offset-2">Open debtors</Link>
              </div>
              <dl className="mt-3 grid grid-cols-1 gap-x-6 text-[14.5px] sm:grid-cols-3">
                <div className="flex justify-between gap-3 py-1.5 sm:block"><dt className="text-ink-500">Sold on credit</dt><dd className="font-semibold sm:text-[18px]">{ghs(r.credit.given)}</dd></div>
                <div className="flex justify-between gap-3 py-1.5 sm:block"><dt className="text-ink-500">Debt money collected</dt><dd className="font-semibold text-cash sm:text-[18px]">{ghs(r.credit.collected)}</dd></div>
                <div className="flex justify-between gap-3 py-1.5 sm:block"><dt className="text-ink-500">Owed to you now</dt><dd className="font-semibold sm:text-[18px]">{ghs(r.credit.owed_now)}{r.credit.overdue_now > 0 && <span className="block text-[12.5px] font-medium text-bad">{ghs(r.credit.overdue_now)} late</span>}</dd></div>
              </dl>
              <p className="mt-2 border-t border-line pt-2 text-[12.5px] text-ink-400">Sales and profit above include credit sales, even before the customer has paid.</p>
            </section>
          )}

          <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
            <section className="card min-w-0 p-5">
              <h2 className="font-display text-[24px] font-semibold">{range === 'today' ? 'By payment type' : 'Daily sales'}</h2>
              {range === 'today' ? (
                r.by_method.length === 0 ? <Empty title="No sales yet today" />
                  : <div className="mt-4 space-y-4">{r.by_method.map(m => (
                    <div key={m.method}>
                      <div className="mb-1.5 flex flex-wrap justify-between gap-x-3 text-[15px]"><span className="font-semibold">{m.method === 'cash' ? 'Cash' : 'Mobile Money'} <span className="font-normal text-ink-400">· {m.count}</span></span><span className="font-semibold">{ghs(m.amount)}</span></div>
                      <div className="h-3 overflow-hidden rounded-full bg-paper-2"><div className={`h-full rounded-full ${m.method === 'cash' ? 'bg-cash' : 'bg-momo'}`} style={{ width: `${methodTotal ? (m.amount / methodTotal) * 100 : 0}%` }} /></div>
                    </div>))}</div>
              ) : <DayChart days={r.by_day} />}
            </section>

            <section className="card min-w-0 p-5">
              <h2 className="font-display text-[24px] font-semibold">Top sellers</h2>
              {r.top_items.length === 0 ? <p className="mt-4 text-[14.5px] text-ink-400">Nothing sold in this period.</p> : (
                <ol className="mt-3 divide-y divide-line">
                  {r.top_items.map((t, i) => (
                    <li key={`${t.name}${t.size}`} className="flex items-center gap-3 py-2.5">
                      <span className="w-5 font-display text-[20px] text-gold-700">{i + 1}</span>
                      <div className="min-w-0 flex-1"><p className="truncate text-[14.5px] font-semibold">{t.name}</p><p className="text-[12.5px] text-ink-400">{t.size}</p></div>
                      <div className="text-right"><p className="text-[15px] font-semibold">{t.qty}×</p><p className="text-[12.5px] text-ink-400">{ghsShort(t.amount)}</p></div>
                    </li>))}
                </ol>
              )}
            </section>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="card min-w-0 p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[24px] font-semibold">Needs re-ordering</h2>
                {can('inventory') && <Link href="/inventory" className="text-[14px] font-semibold text-gold-700 underline underline-offset-2">Open stock</Link>}
              </div>
              {!low.data ? <div className="py-6 text-ink-400"><Spinner /></div> : low.data.low.length === 0
                ? <p className="mt-3 text-[14.5px] text-ink-400">Everything is above its warning level.</p>
                : <ul className="mt-3 divide-y divide-line">{low.data.low.slice(0, 8).map(l => (
                  <li key={l.variant_id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0 text-[14.5px] leading-snug">{l.product_name}<span className="block text-[13px] text-ink-400">{l.size_label}</span></span>
                    <Badge tone={l.is_out ? 'bad' : 'warn'}>{l.is_out ? 'Sold out' : `${l.on_hand} left`}</Badge>
                  </li>))}
                  {low.data.low.length > 8 && <li className="pt-2.5 text-[13px] text-ink-400">+ {low.data.low.length - 8} more</li>}</ul>}
            </section>

            <section className="card min-w-0 p-5">
              <h2 className="font-display text-[24px] font-semibold">By cashier</h2>
              {r.by_cashier.length === 0 ? <p className="mt-3 text-[14.5px] text-ink-400">No sales in this period.</p> : (
                <ul className="mt-3 divide-y divide-line">{r.by_cashier.map(c => (
                  <li key={c.name} className="flex items-center justify-between gap-3 py-2.5"><span className="text-[14.5px] font-semibold">{c.name} <span className="font-normal text-ink-400">· {c.count}</span></span><span className="font-semibold">{ghs(c.total)}</span></li>))}</ul>
              )}
              {can('profit') && r.stock.value_at_cost != null && <p className="mt-4 border-t border-line pt-3 text-[13.5px] text-ink-500">Stock on the shelf: {r.stock.units} bottles, worth {ghs(r.stock.value_at_cost)} at cost.</p>}
            </section>
          </div>
        </div>
      )}
    </div>
  )
}

function Kpi({ label, value, sub, tone, big }: { label: string; value: string; sub?: string; tone?: 'ok' | 'bad'; big?: boolean }) {
  return (
    <div className={`card min-w-0 px-4 py-3.5 sm:px-5 sm:py-4 ${big ? 'bg-ink text-ivory border-ink' : ''}`}>
      <p className={`label !mb-1.5 ${big ? '!text-ink-300' : ''}`}>{label}</p>
      <BigNumber value={value} tabletSize="sm:text-[30px] lg:text-[34px]" className={big ? 'text-gold-300' : tone === 'ok' ? 'text-cash' : tone === 'bad' ? 'text-bad' : ''} />
      {sub && <p className={`mt-1.5 text-[13px] ${big ? 'text-ink-300' : 'text-ink-400'}`}>{sub}</p>}
    </div>
  )
}

function DayChart({ days }: { days: Report['by_day'] }) {
  const max = useMemo(() => Math.max(1, ...days.map(d => Number(d.total))), [days])
  const W = 640, H = 220, pad = 8
  const bw = (W - pad * 2) / days.length
  const peak = days.reduce((a, d) => (Number(d.total) > Number(a.total) ? d : a), days[0])
  return (
    <div className="mt-4">
      <svg viewBox={`0 0 ${W} ${H + 26}`} className="w-full" role="img" aria-label="Sales per day">
        {[0.25, 0.5, 0.75, 1].map(f => <line key={f} x1={0} x2={W} y1={H - H * f} y2={H - H * f} stroke="#E3DAC4" strokeDasharray="3 5" />)}
        {days.map((d, i) => {
          const h = (Number(d.total) / max) * (H - 6)
          const x = pad + i * bw
          return (
            <g key={d.date}>
              <rect x={x + bw * 0.18} y={H - h} width={bw * 0.64} height={Math.max(h, d.total > 0 ? 2 : 0)} rx={Math.min(5, bw * 0.2)} fill={d === peak && peak.total > 0 ? '#C49A3A' : '#17140E'}><title>{`${d.date}: ${ghs(d.total)} (${d.count} sales)`}</title></rect>
              {(days.length <= 10 || i % Math.ceil(days.length / 8) === 0) && (
                <text x={x + bw / 2} y={H + 18} textAnchor="middle" fontSize="12" fill="#8B846F">{d.date.slice(8)}/{d.date.slice(5, 7)}</text>
              )}
            </g>
          )
        })}
      </svg>
      <p className="mt-1 text-[13px] text-ink-400">Best day: {peak.total > 0 ? `${peak.date.slice(8)}/${peak.date.slice(5, 7)} · ${ghs(peak.total)}` : '—'}</p>
    </div>
  )
}
