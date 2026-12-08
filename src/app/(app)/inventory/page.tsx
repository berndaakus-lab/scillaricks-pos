'use client'
import { useMemo, useState } from 'react'
import { History, PackagePlus, Search, Trash2 } from 'lucide-react'
import { useSession } from '@/components/session-context'
import { Thumb } from '@/components/product-image'
import { Badge, BigNumber, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, useToast } from '@/components/ui'
import { api, errorText, fmtDateTime, useApi } from '@/lib/client'
import { ghs } from '@/lib/money'
import type { InventoryRow, Movement, Supplier } from '@/lib/types'

type Filter = 'all' | 'low' | 'out'
const stateOf = (v: InventoryRow) => (!v.track_stock ? 'na' : v.on_hand <= 0 ? 'out' : v.on_hand <= v.low_level ? 'low' : 'ok')
const label = (v: InventoryRow) => `${v.product.brand ? `${v.product.brand} ` : ''}${v.product.name} · ${v.size_label}`

export default function InventoryPage() {
  const { can } = useSession()
  const { data, error, loading, reload } = useApi<{ variants: InventoryRow[] }>('/api/inventory')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [adjust, setAdjust] = useState<InventoryRow | null>(null)
  const [history, setHistory] = useState<InventoryRow | null>(null)
  const [receiving, setReceiving] = useState(false)

  const rows = data?.variants ?? []
  const counts = useMemo(() => ({
    low: rows.filter(r => stateOf(r) === 'low').length,
    out: rows.filter(r => stateOf(r) === 'out').length,
    units: rows.reduce((s, r) => s + (r.track_stock ? Math.max(r.on_hand, 0) : 0), 0),
    value: rows.reduce((s, r) => s + (r.track_stock ? Math.max(r.on_hand, 0) * (r.cost ?? 0) : 0), 0),
  }), [rows])

  // What the shelf would earn if every bottle sold at full price. Sizes without a cost price are left
  // out (their whole price would look like profit) and counted, so the owner knows to fill them in.
  const expected = useMemo(() => {
    const onShelf = rows.filter(r => r.track_stock && r.on_hand > 0)
    const priced = onShelf.filter(r => (r.cost ?? 0) > 0)
    return {
      profit: priced.reduce((s, r) => s + r.on_hand * (r.price - (r.cost ?? 0)), 0),
      sales: priced.reduce((s, r) => s + r.on_hand * r.price, 0),
      noCost: onShelf.length - priced.length,
    }
  }, [rows])

  const shown = useMemo(() => {
    const tokens = q.toLowerCase().split(/\s+/).filter(Boolean)
    return rows.filter(r => {
      const s = stateOf(r)
      if (filter === 'low' && s !== 'low') return false
      if (filter === 'out' && s !== 'out') return false
      const hay = `${label(r)} ${r.sku ?? ''} ${r.barcode ?? ''}`.toLowerCase()
      return tokens.every(t => hay.includes(t))
    })
  }, [rows, q, filter])

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Stock" sub="What is on the shelf, and what needs re-ordering."
        actions={<button onClick={() => setReceiving(true)} className="btn-gold"><PackagePlus size={19} /> Receive stock</button>} />

      {/* Owner: three counts, then the two money cards. Others: four counts. */}
      <div className={`mb-5 grid grid-cols-2 gap-3 ${can('profit') ? 'md:grid-cols-6 [&>*]:md:col-span-2 [&>*:nth-child(1)]:col-span-2 [&>*:nth-child(n+4)]:md:col-span-3' : 'md:grid-cols-4'}`}>
        <Stat label="Bottles in stock" value={counts.units.toLocaleString()} />
        <Stat label="Running low" value={String(counts.low)} tone={counts.low ? 'warn' : undefined} onClick={() => setFilter('low')} />
        <Stat label="Sold out" value={String(counts.out)} tone={counts.out ? 'bad' : undefined} onClick={() => setFilter('out')} />
        {can('profit') ? (
          <>
            <Stat label="Stock value (cost)" value={ghs(counts.value)} />
            <Stat label="Expected profit" value={ghs(expected.profit)} tone={expected.profit < 0 ? 'bad' : 'ok'}
              sub={<>
                If it all sells for {ghs(expected.sales)}
                {expected.noCost > 0 && <span className="mt-0.5 block font-medium text-warn">{expected.noCost} size{expected.noCost === 1 ? ' has' : 's have'} no cost price, not counted</span>}
              </>} />
          </>
        ) : <Stat label="Sizes tracked" value={String(rows.filter(r => r.track_stock).length)} />}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search stock" aria-label="Search stock" className="input pl-11" />
        </div>
        <div className="flex gap-2">
          {(['all', 'low', 'out'] as const).map(f => (
            <button key={f} className="chip" data-on={filter === f} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : f === 'low' ? 'Running low' : 'Sold out'}</button>
          ))}
        </div>
      </div>

      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      <div className="card overflow-hidden">
        {loading && !data ? <div className="grid place-items-center py-16 text-ink-400"><Spinner size={26} /></div>
          : shown.length === 0 ? <Empty title={rows.length ? 'Nothing matches' : 'No stock yet'}>{rows.length ? 'Try another filter.' : 'Add products first, then receive stock here.'}</Empty>
          : (
            <ul className="divide-y divide-line">
              {shown.map(r => {
                const s = stateOf(r)
                return (
                  <li key={r.id}>
                    <button onClick={() => setAdjust(r)} aria-label={`Adjust stock: ${label(r)}`} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-paper active:bg-paper">
                      <Thumb src={r.product.image} name={r.product.name} size={44} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold leading-snug">{r.product.name}</p>
                        <p className="text-[13px] leading-snug text-ink-400"><span className="font-semibold text-ink-600">{r.size_label}</span> · {[r.product.brand, ghs(r.price), r.sku].filter(Boolean).join(' · ')}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className={`font-display text-[28px] font-semibold leading-none ${s === 'out' ? 'text-bad' : s === 'low' ? 'text-warn' : ''}`}>{r.track_stock ? r.on_hand : '–'}</span>
                        {s === 'out' && <Badge tone="bad">Sold out</Badge>}
                        {s === 'low' && <Badge tone="warn">Low</Badge>}
                        {s === 'na' && <Badge>Not tracked</Badge>}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
      </div>

      <AdjustModal row={adjust} onClose={() => setAdjust(null)} onDone={() => { setAdjust(null); reload() }} onHistory={() => { setHistory(adjust); setAdjust(null) }} />
      <HistoryModal row={history} onClose={() => setHistory(null)} />
      <ReceiveModal open={receiving} rows={rows} onClose={() => setReceiving(false)} onDone={() => { setReceiving(false); reload() }} />
    </div>
  )
}

function Stat({ label, value, tone, sub, onClick }: { label: string; value: string; tone?: 'warn' | 'bad' | 'ok'; sub?: React.ReactNode; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={`card min-w-0 px-4 py-3 text-left sm:py-3.5 ${onClick ? 'hover:border-line-strong' : ''}`}>
      <p className="label !mb-1">{label}</p>
      <BigNumber value={value} className={tone === 'warn' ? 'text-warn' : tone === 'bad' ? 'text-bad' : tone === 'ok' ? 'text-cash' : ''} />
      {sub && <p className="mt-1.5 text-[12px] leading-snug text-ink-400">{sub}</p>}
    </Tag>
  )
}

// ───────────── count / damage / return / correction ─────────────

function AdjustModal({ row, onClose, onDone, onHistory }: { row: InventoryRow | null; onClose: () => void; onDone: () => void; onHistory: () => void }) {
  const toast = useToast()
  const [kind, setKind] = useState<'count' | 'damage' | 'return' | 'manual'>('count')
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const reset = () => { setKind('count'); setQty(''); setNote(''); setErr(null) }
  const n = qty === '' || qty === '-' ? NaN : Number(qty)

  async function save() {
    if (!row) return
    setBusy(true); setErr(null)
    try {
      const body = kind === 'count' ? { kind, variant_id: row.id, counted: n, note: note || undefined }
        : { kind, variant_id: row.id, delta: n, note: note || undefined }
      const r = await api<{ changed: number }>('/api/inventory/adjust', { body })
      toast(r.changed === 0 ? 'No change, the count matches.' : `Stock ${r.changed > 0 ? 'up' : 'down'} by ${Math.abs(r.changed)}.`, 'ok')
      reset(); onDone()
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  const KINDS = [
    ['count', 'Shelf count', 'I counted the shelf'],
    ['damage', 'Damaged / lost', 'Broken, expired, stolen'],
    ['return', 'Customer return', 'Bottle came back'],
    ['manual', 'Correction', 'Fix a mistake (+ or −)'],
  ] as const

  return (
    <Modal open={!!row} onClose={() => { reset(); onClose() }} title="Adjust stock"
      footer={<button onClick={save} disabled={busy || Number.isNaN(n)} className="btn-primary w-full">{busy ? <Spinner /> : 'Save'}</button>}>
      {row && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-paper-2 px-4 py-3">
            <div className="min-w-0">
              <p className="font-semibold leading-snug">{label(row)}</p>
              <p className="text-[14px] text-ink-500">Now: <b>{row.on_hand}</b> in stock</p>
            </div>
            <button type="button" onClick={onHistory} className="btn-quiet btn-sm shrink-0"><History size={16} /> History</button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {KINDS.map(([k, t, s]) => (
              <button key={k} onClick={() => { setKind(k); setQty('') }} aria-pressed={kind === k}
                className={`rounded-xl border px-3 py-2.5 text-left ${kind === k ? 'border-ink bg-ink text-ivory' : 'border-line-strong bg-ivory'}`}>
                <span className="block text-[14.5px] font-semibold">{t}</span>
                <span className={`block text-[12px] ${kind === k ? 'text-ink-300' : 'text-ink-400'}`}>{s}</span>
              </button>
            ))}
          </div>
          <Field label={kind === 'count' ? 'How many are on the shelf now?' : kind === 'manual' ? 'Change (use − to remove)' : 'How many?'}>
            <input className="input text-[22px]" inputMode={kind === 'manual' ? 'text' : 'numeric'} autoFocus value={qty}
              onChange={e => setQty(e.target.value.replace(kind === 'manual' ? /[^0-9-]/g : /\D/g, ''))} />
          </Field>
          {kind === 'count' && !Number.isNaN(n) && <p className="text-[14px] text-ink-500">Difference: <b>{n - row.on_hand > 0 ? '+' : ''}{n - row.on_hand}</b></p>}
          <Field label={kind === 'damage' || kind === 'manual' ? 'Reason (required)' : 'Note (optional)'}><input className="input" value={note} onChange={e => setNote(e.target.value)} /></Field>
          {err && <p role="alert" className="text-[14px] font-medium text-bad">{err}</p>}
        </div>
      )}
    </Modal>
  )
}

// ───────────── ledger for one size ─────────────

const KIND_LABEL: Record<string, string> = {
  receive: 'Received', sale: 'Sold', sale_void: 'Sale voided', count: 'Shelf count', damage: 'Damaged / lost', return: 'Customer return', manual: 'Correction',
}

function HistoryModal({ row, onClose }: { row: InventoryRow | null; onClose: () => void }) {
  const { data, error } = useApi<{ movements: Movement[] }>(row ? `/api/inventory/${row.id}/movements` : null)
  return (
    <Modal open={!!row} onClose={onClose} title="Stock history">
      {row && <p className="mb-3 font-semibold">{label(row)}</p>}
      {error && <ErrorBox>{error}</ErrorBox>}
      {!data && !error && <div className="grid place-items-center py-10 text-ink-400"><Spinner size={24} /></div>}
      {data && (data.movements.length === 0 ? <p className="py-8 text-center text-ink-400">No movements yet.</p> : (
        <ul className="divide-y divide-line">
          {data.movements.map(m => (
            <li key={m.id} className="flex items-center gap-3 py-3">
              <span className={`w-12 text-right font-display text-[24px] font-semibold ${m.qty > 0 ? 'text-cash' : 'text-ink'}`}>{m.qty > 0 ? '+' : ''}{m.qty}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-semibold">{KIND_LABEL[m.kind] ?? m.kind}{m.note ? <span className="font-normal text-ink-500"> · {m.note}</span> : ''}</p>
                <p className="text-[12.5px] text-ink-400">{fmtDateTime(m.at)}{m.staff ? ` · ${m.staff.name}` : ''}</p>
              </div>
              <span className="text-[13px] text-ink-400">→ {m.balance_after}</span>
            </li>
          ))}
        </ul>
      ))}
    </Modal>
  )
}

// ───────────── goods received ─────────────

type RLine = { variant_id: string; label: string; qty: string; cost: string }

function ReceiveModal({ open, rows, onClose, onDone }: { open: boolean; rows: InventoryRow[]; onClose: () => void; onDone: () => void }) {
  const { can } = useSession()
  const toast = useToast()
  const { data: sup, reload: reloadSup } = useApi<{ suppliers: Supplier[] }>(open ? '/api/suppliers' : null)
  const [supplier, setSupplier] = useState('')
  const [newSupplier, setNewSupplier] = useState('')
  const [reference, setReference] = useState('')
  const [find, setFind] = useState('')
  const [lines, setLines] = useState<RLine[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const matches = useMemo(() => {
    const tokens = find.toLowerCase().split(/\s+/).filter(Boolean)
    if (!tokens.length) return []
    return rows.filter(r => !lines.some(l => l.variant_id === r.id) && tokens.every(t => `${label(r)} ${r.sku ?? ''} ${r.barcode ?? ''}`.toLowerCase().includes(t))).slice(0, 6)
  }, [find, rows, lines])

  const close = () => { setLines([]); setFind(''); setSupplier(''); setReference(''); setErr(null); onClose() }

  async function addSupplier() {
    if (!newSupplier.trim()) return
    try {
      const r = await api<{ supplier: Supplier }>('/api/suppliers', { body: { name: newSupplier.trim() } })
      await reloadSup(); setSupplier(r.supplier.id); setNewSupplier('')
    } catch (e) { setErr(errorText(e)) }
  }

  const valid = lines.length > 0 && lines.every(l => Number(l.qty) >= 1 && l.cost !== '' && Number(l.cost) >= 0)

  async function save() {
    setBusy(true); setErr(null)
    try {
      await api('/api/inventory/receive', {
        body: { supplier_id: supplier || null, reference: reference || null,
          lines: lines.map(l => ({ variant_id: l.variant_id, qty: Number(l.qty), unit_cost: Number(l.cost) })) },
      })
      toast('Stock received.', 'ok'); setLines([]); setFind(''); setSupplier(''); setReference(''); onDone()
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={close} title="Receive stock" wide
      footer={<button onClick={save} disabled={busy || !valid} className="btn-gold w-full">{busy ? <Spinner /> : `Add ${lines.reduce((s, l) => s + (Number(l.qty) || 0), 0)} bottles to stock`}</button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Supplier">
          <select className="input" value={supplier} onChange={e => setSupplier(e.target.value)}>
            <option value="">No supplier / not listed</option>
            {sup?.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Invoice / reference (optional)"><input className="input" value={reference} onChange={e => setReference(e.target.value)} /></Field>
      </div>
      <div className="mt-2 flex gap-2">
        <input className="input h-10 text-[14px]" value={newSupplier} onChange={e => setNewSupplier(e.target.value)} placeholder="New supplier name" aria-label="New supplier" />
        <button onClick={addSupplier} disabled={!newSupplier.trim()} className="btn-quiet btn-sm shrink-0">Add supplier</button>
      </div>

      <div className="relative mt-5">
        <Field label="Add a perfume to this delivery">
          <input className="input" value={find} onChange={e => setFind(e.target.value)} placeholder="Type a name, size or barcode" />
        </Field>
        {matches.length > 0 && (
          <ul className="absolute inset-x-0 z-10 mt-1 overflow-hidden rounded-xl border border-line-strong bg-ivory shadow-lift">
            {matches.map(r => (
              <li key={r.id}>
                <button onClick={() => { setLines(l => [...l, { variant_id: r.id, label: label(r), qty: '', cost: r.cost != null && r.cost > 0 ? String(r.cost) : '' }]); setFind('') }}
                  className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-paper">
                  <span className="flex items-center gap-3"><Thumb src={r.product.image} name={r.product.name} size={36} /><span className="text-[14.5px] font-medium">{label(r)}</span></span><span className="text-[13px] text-ink-400">{r.on_hand} now</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {lines.length > 0 && (
        <ul className="mt-4 space-y-2">
          {lines.map((l, i) => (
            <li key={l.variant_id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2.5">
              <span className="min-w-[150px] flex-1 text-[14.5px] font-semibold">{l.label}</span>
              <input value={l.qty} onChange={e => setLines(ls => ls.map((x, j) => j === i ? { ...x, qty: e.target.value.replace(/\D/g, '') } : x))} inputMode="numeric" placeholder="Qty" aria-label="Quantity" className="input h-10 w-20 text-center" />
              <input value={l.cost} onChange={e => setLines(ls => ls.map((x, j) => j === i ? { ...x, cost: e.target.value.replace(/[^0-9.]/g, '') } : x))} inputMode="decimal" placeholder="Cost each" aria-label="Cost each" className="input h-10 w-28 text-center" />
              <button onClick={() => setLines(ls => ls.filter((_, j) => j !== i))} aria-label="Remove" className="grid h-10 w-10 place-items-center rounded-lg text-ink-400 hover:text-bad"><Trash2 size={17} /></button>
            </li>
          ))}
        </ul>
      )}
      {can('profit') ? <p className="mt-3 text-[12.5px] text-ink-400">Cost each is what you paid per bottle. The average cost of each size updates automatically.</p>
        : <p className="mt-3 text-[12.5px] text-ink-400">Cost each is what was paid per bottle.</p>}
      {err && <p role="alert" className="mt-3 text-[14px] font-medium text-bad">{err}</p>}
    </Modal>
  )
}
