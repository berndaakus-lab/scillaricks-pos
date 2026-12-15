'use client'
import { useCallback, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, CalendarClock, HandCoins, Minus, Plus, Search, ShoppingBag, Trash2, X, Banknote, Smartphone, UserRound, Percent } from 'lucide-react'
import { useSession } from '@/components/session-context'
import { CashModal, MomoModal, SaleComplete, type SalePayload } from '@/components/pay-modals'
import { CreditModal } from '@/components/credit-modal'
import { Thumb } from '@/components/product-image'
import { BigNumber, Empty, ErrorBox, Spinner, useToast } from '@/components/ui'
import { api, fmtDate, useApi } from '@/lib/client'
import { ghs, ghsShort, round2 } from '@/lib/money'
import { normalizePhone } from '@/lib/phone'
import type { CatalogProduct, CatalogVariant, Category, Receipt } from '@/lib/types'

type Line = { variant_id: string; qty: number; image: string | null; product: string; brand: string | null; size: string; price: number; max: number }

export default function SellPage() {
  const { shop, can } = useSession()
  const toast = useToast()
  const { data, error, loading, reload } = useApi<{ products: CatalogProduct[]; categories: Category[] }>('/api/catalog')

  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>('all')
  const [cart, setCart] = useState<Line[]>([])
  const [cartOpen, setCartOpen] = useState(false)
  const [discMode, setDiscMode] = useState<'amount' | 'percent'>('amount')
  const [discValue, setDiscValue] = useState('')
  const [custPhone, setCustPhone] = useState('')
  const [custName, setCustName] = useState('')
  const [optIn, setOptIn] = useState(false)
  const [lateOn, setLateOn] = useState(false)          // owner: the sale happened on an earlier day
  const [lateDate, setLateDate] = useState('')
  const [lateTime, setLateTime] = useState('18:00')
  const [paying, setPaying] = useState<'cash' | 'momo' | 'credit' | null>(null)
  const [done, setDone] = useState<Receipt | null>(null)
  const search = useRef<HTMLInputElement>(null)

  const allowNeg = shop.allow_negative_stock
  const limitFor = (v: CatalogVariant) => (v.track_stock && !allowNeg ? Math.max(v.on_hand, 0) : 999)

  // ── catalogue filtering ─────────────────────────────────────────────
  const products = useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
    return (data?.products ?? [])
      .filter(p => category === 'all' || p.category_id === category)
      .filter(p => tokens.every(t =>
        [p.name, p.brand ?? '', ...p.variants.flatMap(v => [v.size_label, v.sku ?? '', v.barcode ?? ''])].join(' ').toLowerCase().includes(t)))
      .sort((a, b) => (a.brand ?? '').localeCompare(b.brand ?? '') || a.name.localeCompare(b.name))
  }, [data, query, category])

  // ── cart ────────────────────────────────────────────────────────────
  const add = useCallback((p: CatalogProduct, v: CatalogVariant) => {
    const max = limitFor(v)
    if (max <= 0) { toast(`${p.name} ${v.size_label} is out of stock.`, 'bad'); return }
    const existing = cart.find(l => l.variant_id === v.id)
    if ((existing?.qty ?? 0) + 1 > max) { toast(`Only ${max} of ${p.name} ${v.size_label} in stock.`, 'bad'); return }
    setCart(c => existing
      ? c.map(l => l.variant_id === v.id ? { ...l, qty: l.qty + 1 } : l)
      : [...c, { variant_id: v.id, qty: 1, image: p.image, product: p.name, brand: p.brand, size: v.size_label, price: v.price, max }])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, toast, allowNeg])

  const setQty = (id: string, qty: number) => {
    setCart(c => c.flatMap(l => {
      if (l.variant_id !== id) return [l]
      if (qty <= 0) return []
      if (qty > l.max) { toast(`Only ${l.max} in stock.`, 'bad'); return [l] }
      return [{ ...l, qty }]
    }))
  }

  function onSearchEnter() {
    const q = query.trim().toLowerCase()
    if (!q) return
    // A barcode scanner types the code and presses Enter: add that exact size.
    for (const p of data?.products ?? []) {
      const v = p.variants.find(x => x.barcode?.toLowerCase() === q || x.sku?.toLowerCase() === q)
      if (v) { add(p, v); setQuery(''); return }
    }
  }

  const subtotal = round2(cart.reduce((s, l) => s + l.price * l.qty, 0))
  const units = cart.reduce((s, l) => s + l.qty, 0)
  const discount = useMemo(() => {
    const n = Number(discValue)
    if (!can('discount') || !n || n < 0) return 0
    const d = discMode === 'percent' ? round2(subtotal * Math.min(n, 100) / 100) : round2(n)
    return Math.min(d, subtotal)
  }, [discValue, discMode, subtotal, can])
  const total = round2(subtotal - discount)

  const customerPhone = normalizePhone(custPhone)
  const lateReady = lateOn && !!lateDate && !!lateTime
  const payload: SalePayload = {
    items: cart.map(l => ({ variant_id: l.variant_id, qty: l.qty })),
    discount,
    customer: custPhone.trim() ? { phone: custPhone.trim(), name: custName.trim() || undefined, opt_in: optIn } : undefined,
    sale_at: lateReady ? `${lateDate}T${lateTime}` : undefined,
  }

  function startPay(method: 'cash' | 'momo' | 'credit') {
    if (lateOn && !lateReady) { toast('Choose the day the sale happened, or switch the earlier-day option off.', 'bad'); setCartOpen(true); return }
    if (custPhone.trim() && !customerPhone) { toast('The customer phone number is not valid. Fix it or clear it.', 'bad'); setCartOpen(true); return }
    setPaying(method)
  }

  function finished(r: Receipt) {
    setPaying(null); setDone(r); reload()
  }

  function newSale() {
    setDone(null); setCart([]); setCartOpen(false); setDiscValue(''); setCustPhone(''); setCustName(''); setOptIn(false)
    // The earlier-day choice deliberately stays on (several late sales are usually entered in a row);
    // the cart shows a loud banner and the pay buttons name the day, until the owner switches it off.
    setQuery(''); search.current?.focus()
  }

  const panel = (showTitle: boolean) => (
    <CartPanel showTitle={showTitle}
      cart={cart} setQty={setQty} clear={() => setCart([])} subtotal={subtotal} discount={discount} total={total}
      canDiscount={can('discount')} discMode={discMode} setDiscMode={setDiscMode} discValue={discValue} setDiscValue={setDiscValue}
      custPhone={custPhone} setCustPhone={setCustPhone} custName={custName} setCustName={setCustName} optIn={optIn} setOptIn={setOptIn}
      canBackdate={can('backdate')} lateOn={lateOn} setLateOn={setLateOn} lateDate={lateDate} setLateDate={setLateDate}
      lateTime={lateTime} setLateTime={setLateTime}
      onPay={startPay}
    />
  )

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_390px] lg:gap-6">
      {/* ───────── catalogue ───────── */}
      <section aria-label="Catalogue">
        <div className="sticky top-14 z-20 -mx-4 bg-paper px-4 pb-3 pt-1 md:top-0 md:-mx-7 md:px-7 md:pt-0 lg:-mr-6 lg:pr-6">
          <div className="relative">
            <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-400" />
            <input ref={search} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') onSearchEnter() }}
              placeholder="Search or scan a barcode" aria-label="Search products"
              className="input h-14 pl-12 pr-12 text-[17px]" />
            {query && <button onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-ink-400 hover:bg-paper-2"><X size={18} /></button>}
          </div>
          <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 md:-mx-7 md:px-7">
            <button className="chip shrink-0" data-on={category === 'all'} onClick={() => setCategory('all')}>All</button>
            {data?.categories.map(c => (
              <button key={c.id} className="chip shrink-0" data-on={category === c.id} onClick={() => setCategory(c.id)}>{c.name}</button>
            ))}
          </div>
        </div>

        {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
        {loading && !data && <div className="grid place-items-center py-24 text-ink-400"><Spinner size={28} /></div>}

        {data && products.length === 0 && (
          <Empty title={query || category !== 'all' ? 'Nothing matches' : 'No products yet'}>
            {query || category !== 'all'
              ? 'Try a shorter search or another category.'
              : can('products') ? <>Add your first perfume in <Link href="/products" className="font-semibold text-gold-700 underline">Products</Link>.</> : 'Ask the owner to add products.'}
          </Empty>
        )}

        <div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {products.map(p => (
            <ProductTile key={p.id} product={p} cart={cart} limitFor={limitFor} onAdd={v => add(p, v)} />
          ))}
        </div>
      </section>

      {/* ───────── cart: a column on laptops/landscape tablets ───────── */}
      <aside className="hidden lg:block">
        <div className="sticky top-7 flex h-[calc(100dvh-3.5rem)] flex-col overflow-hidden rounded-2xl border border-line bg-ivory shadow-lift">{panel(true)}</div>
      </aside>

      {/* ───────── cart: a bar + sheet on phones and portrait tablets ───────── */}
      {cart.length > 0 && (
        <button onClick={() => setCartOpen(true)}
          className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex h-14 items-center justify-between rounded-2xl bg-ink px-5 text-ivory shadow-lift md:bottom-4 md:left-[108px] lg:hidden">
          <span className="flex items-center gap-2.5 font-semibold"><ShoppingBag size={20} /> {units} item{units > 1 ? 's' : ''}</span>
          <span className="font-display text-[24px] font-semibold text-gold-300">{ghs(total)}</span>
        </button>
      )}
      {cartOpen && (
        <div className="anim-fade fixed inset-0 z-50 flex flex-col bg-ivory lg:hidden" role="dialog" aria-modal="true" aria-label="Current sale">
          <div className="flex h-14 shrink-0 items-center justify-between bg-ink-950 pl-4 pr-2 pt-[env(safe-area-inset-top)]">
            <h2 className="font-display text-[24px] font-semibold text-gold-300">Current sale</h2>
            <button onClick={() => setCartOpen(false)} className="flex h-11 items-center gap-1.5 rounded-lg px-3 text-[14px] font-medium text-ivory active:bg-white/10"><ArrowLeft size={18} /> Back to perfumes</button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col pb-[env(safe-area-inset-bottom)]">{panel(false)}</div>
        </div>
      )}

      <CashModal open={paying === 'cash'} total={total} payload={payload} onClose={() => setPaying(null)} onDone={finished} />
      <MomoModal open={paying === 'momo'} total={total} onClose={() => setPaying(null)}
        onConfirm={async (reference, client_ref) => finished((await api<{ sale: Receipt }>('/api/sales/momo', { body: { ...payload, reference, client_ref } })).sale)} />
      <CreditModal open={paying === 'credit'} total={total} payload={payload} creditDays={shop.credit_days} needsPin={!can('credit')}
        defaultPhone={custPhone} defaultName={custName} onClose={() => setPaying(null)} onDone={finished} />
      <SaleComplete receipt={done} onNew={newSale} />
    </div>
  )
}

// ───────────────────────── product tile ─────────────────────────

function ProductTile({ product: p, cart, limitFor, onAdd }: {
  product: CatalogProduct; cart: Line[]; limitFor: (v: CatalogVariant) => number; onAdd: (v: CatalogVariant) => void
}) {
  return (
    <article className="card flex flex-col p-4 transition hover:border-line-strong">
      <div className="flex items-start gap-3">
        <Thumb src={p.image} name={p.name} size={64} />
        <div className="min-w-0 pt-0.5">
          {p.brand && <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold-700">{p.brand}</p>}
          <h3 className="mt-0.5 font-display text-[22px] font-semibold leading-[1.08]">{p.name}</h3>
        </div>
      </div>
      <div className="mt-3.5 flex flex-wrap gap-2">
        {p.variants.map(v => {
          const inCart = cart.find(l => l.variant_id === v.id)?.qty ?? 0
          const out = limitFor(v) <= 0
          const low = !out && v.track_stock && v.on_hand <= v.low_level
          return (
            <button key={v.id} onClick={() => onAdd(v)} disabled={out}
              aria-label={`Add ${p.name} ${v.size_label}, ${ghsShort(v.price)}${out ? ', out of stock' : ''}`}
              className={`relative min-w-[92px] rounded-xl border px-3.5 py-2 text-left transition active:scale-95
                ${out ? 'cursor-not-allowed border-line bg-paper-2 text-ink-300'
                  : 'border-line-strong bg-paper hover:border-gold hover:bg-gold-50'}`}>
              <span className={`block text-[15px] font-semibold ${out ? 'line-through' : ''}`}>{v.size_label}</span>
              <span className="block text-[14px] text-ink-500">{ghsShort(v.price)}</span>
              {(out || low) && (
                <span className={`mt-0.5 block text-[11.5px] font-semibold ${out ? 'text-bad' : 'text-warn'}`}>{out ? 'Sold out' : `${v.on_hand} left`}</span>
              )}
              {inCart > 0 && (
                <span className="absolute -right-2 -top-2 grid h-6 min-w-[24px] place-items-center rounded-full bg-ink px-1.5 text-[12px] font-bold text-gold-300">{inCart}</span>
              )}
            </button>
          )
        })}
      </div>
    </article>
  )
}

// ───────────────────────── cart panel ─────────────────────────

type CartProps = {
  cart: Line[]; setQty: (id: string, q: number) => void; clear: () => void
  subtotal: number; discount: number; total: number
  canDiscount: boolean; discMode: 'amount' | 'percent'; setDiscMode: (m: 'amount' | 'percent') => void
  discValue: string; setDiscValue: (v: string) => void
  custPhone: string; setCustPhone: (v: string) => void; custName: string; setCustName: (v: string) => void
  optIn: boolean; setOptIn: (v: boolean) => void
  canBackdate: boolean; lateOn: boolean; setLateOn: (v: boolean) => void
  lateDate: string; setLateDate: (v: string) => void; lateTime: string; setLateTime: (v: string) => void
  onPay: (m: 'cash' | 'momo' | 'credit') => void
}

const DAY_MS = 86_400_000
/** Shop dates are UTC dates (Ghana is UTC+0). */
const shopDay = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10)

function CartPanel(p: CartProps & { showTitle?: boolean }) {
  const [showCustomer, setShowCustomer] = useState(false)
  const empty = p.cart.length === 0
  const lateSet = p.lateOn && !!p.lateDate
  const lateLabel = lateSet ? fmtDate(`${p.lateDate}T12:00:00Z`) : null

  return (
    <>
      {(p.showTitle !== false || !empty) && (
        <div className="flex min-h-[52px] items-center justify-between border-b border-line px-4 sm:px-5">
          {p.showTitle !== false ? <h2 className="font-display text-[24px] font-semibold leading-none">Current sale</h2> : <span className="text-[13.5px] text-ink-400">{p.cart.length} line{p.cart.length === 1 ? '' : 's'}</span>}
          {!empty && <button onClick={p.clear} className="flex h-10 items-center gap-1.5 px-1 text-[13.5px] font-medium text-ink-400 hover:text-bad"><Trash2 size={15} /> Clear all</button>}
        </div>
      )}

      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto">
        {empty ? (
          <div className="grid h-full place-items-center px-8 py-12 text-center">
            <div>
              <ShoppingBag size={34} strokeWidth={1.4} className="mx-auto text-ink-300" />
              <p className="mt-3 font-display text-[22px] font-semibold text-ink-500">Nothing here yet</p>
              <p className="mt-1 text-[14px] text-ink-400">Tap a size on a perfume to add it.</p>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {p.cart.map(l => (
              <li key={l.variant_id} className="px-4 py-3 sm:px-5">
                <div className="flex items-start gap-3">
                  <Thumb src={l.image} name={l.product} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold leading-snug">{l.product}</p>
                    <p className="text-[13px] leading-snug text-ink-400">{l.brand ? `${l.brand} · ` : ''}{l.size} · {ghs(l.price)} each</p>
                  </div>
                  <p className="shrink-0 pt-0.5 text-[15px] font-semibold">{ghs(l.price * l.qty)}</p>
                </div>
                <div className="mt-2 flex items-center justify-end gap-1.5">
                  <button onClick={() => p.setQty(l.variant_id, l.qty - 1)} aria-label={l.qty === 1 ? 'Remove' : 'One less'} className="grid h-10 w-10 place-items-center rounded-lg border border-line-strong hover:bg-paper-2">
                    {l.qty === 1 ? <Trash2 size={16} className="text-bad" /> : <Minus size={16} />}
                  </button>
                  <span className="w-9 text-center text-[16px] font-semibold">{l.qty}</span>
                  <button onClick={() => p.setQty(l.variant_id, l.qty + 1)} aria-label="One more" className="grid h-10 w-10 place-items-center rounded-lg border border-line-strong hover:bg-paper-2"><Plus size={16} /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-line bg-paper/60 px-5 pb-5 pt-4">
        {/* owner only: a sale that happened on an earlier day (forgot to ring it up) */}
        {p.canBackdate && (
          <div className={`mb-3 rounded-xl border px-3 py-2.5 ${p.lateOn ? 'border-warn bg-[#FBEBD0]' : 'border-line bg-ivory'}`}>
            <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] font-medium text-ink-600">
              <input type="checkbox" checked={p.lateOn} className="h-5 w-5 accent-[#C49A3A]"
                onChange={e => { p.setLateOn(e.target.checked); if (e.target.checked && !p.lateDate) p.setLateDate(shopDay(-1)) }} />
              <CalendarClock size={16} /> This sale happened on an earlier day
            </label>
            {p.lateOn && (
              <div className="anim-fade mt-2.5 space-y-2">
                <div className="flex gap-2">
                  <input type="date" value={p.lateDate} min={shopDay(-14)} max={shopDay(-1)} onChange={e => p.setLateDate(e.target.value)}
                    aria-label="Day the sale happened" className="input h-11 min-w-0 flex-1" />
                  <input type="time" value={p.lateTime} onChange={e => p.setLateTime(e.target.value)}
                    aria-label="Time the sale happened" className="input h-11 w-28" />
                </div>
                <p className="text-[12.5px] leading-snug text-ink-500">
                  Cash and MoMo only. The sale goes in the reports on that day and the receipt says &ldquo;entered late&rdquo;.
                  Stock comes off now. Cash is not added to today&apos;s cash drawer.
                </p>
              </div>
            )}
          </div>
        )}

        {/* optional extras, tucked away so the common path stays two taps */}
        {!empty && (
          <div className="mb-3 space-y-2.5">
            {p.canDiscount && (
              <div className="flex items-center gap-2">
                <Percent size={16} className="text-ink-400" />
                <span className="text-[13.5px] text-ink-500">Discount</span>
                <div className="ml-auto flex overflow-hidden rounded-lg border border-line-strong">
                  {(['amount', 'percent'] as const).map(m => (
                    <button key={m} onClick={() => p.setDiscMode(m)} aria-pressed={p.discMode === m}
                      className={`h-9 px-3 text-[13px] font-semibold ${p.discMode === m ? 'bg-ink text-ivory' : 'bg-ivory text-ink-500'}`}>{m === 'amount' ? 'GH₵' : '%'}</button>
                  ))}
                </div>
                <input value={p.discValue} onChange={e => p.setDiscValue(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="0"
                  aria-label="Discount" className="input h-9 w-20 rounded-lg px-2.5 text-right text-[15px]" />
              </div>
            )}
            <button onClick={() => setShowCustomer(s => !s)} className="flex items-center gap-2 text-[13.5px] font-medium text-ink-500 hover:text-ink">
              <UserRound size={16} /> {showCustomer ? 'Hide customer' : p.custPhone ? `Customer ${p.custPhone}` : 'Add customer (optional)'}
            </button>
            {showCustomer && (
              <div className="anim-fade space-y-2">
                <input value={p.custPhone} onChange={e => p.setCustPhone(e.target.value)} inputMode="tel" placeholder="Phone, e.g. 024 123 4567" aria-label="Customer phone" className="input h-11" />
                <input value={p.custName} onChange={e => p.setCustName(e.target.value)} placeholder="Name (optional)" aria-label="Customer name" className="input h-11" />
                <label className="flex cursor-pointer items-start gap-2.5 text-[13px] text-ink-500">
                  <input type="checkbox" checked={p.optIn} onChange={e => p.setOptIn(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#C49A3A]" />
                  The customer agrees to receive offers and news from the shop.
                </label>
              </div>
            )}
          </div>
        )}

        <dl className="space-y-1 text-[14.5px]">
          <div className="flex justify-between text-ink-500"><dt>Subtotal</dt><dd>{ghs(p.subtotal)}</dd></div>
          {p.discount > 0 && <div className="flex justify-between text-cash"><dt>Discount</dt><dd>−{ghs(p.discount)}</dd></div>}
        </dl>
        <div className="mt-1 flex items-end justify-between">
          <span className="pb-1 text-[13px] font-semibold uppercase tracking-[0.1em] text-ink-500">Total</span>
          <BigNumber hero value={ghs(p.total)} className="tracking-tight" />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button onClick={() => p.onPay('cash')} disabled={empty || p.total <= 0}
            className="btn h-16 flex-col gap-0.5 rounded-2xl bg-cash text-[17px] text-white hover:bg-cash-dark">
            <Banknote size={22} /> Cash{lateLabel && <span className="text-[12px] font-medium">for {lateLabel}</span>}
          </button>
          <button onClick={() => p.onPay('momo')} disabled={empty || p.total <= 0}
            className="btn h-16 flex-col gap-0.5 rounded-2xl bg-momo text-[17px] text-ink-950 hover:bg-momo-dark">
            <Smartphone size={22} /> MoMo{lateLabel && <span className="text-[12px] font-medium">for {lateLabel}</span>}
          </button>
        </div>
        <button onClick={() => p.onPay('credit')} disabled={empty || p.total <= 0 || p.lateOn} className="btn-quiet mt-2.5 w-full">
          <HandCoins size={18} /> {p.lateOn ? 'Credit is not available for earlier days' : 'Pay later (credit)'}
        </button>
      </div>
    </>
  )
}
