'use client'
import Link from 'next/link'
import { useActionState, useState } from 'react'
import { useCart } from './cart'
import { MomoDetails } from './momo'
import { Niche } from './niche'
import { placeOrder } from '../app/(shop)/checkout/actions'
import { ghs } from '../lib/format'
import type { LineInfo } from '../lib/catalog'
import type { Momo, Zone } from '../lib/shop'

/** Cart lines joined with today's names and prices. Sizes that are gone are reported separately. */
function useLines(lookup: Record<string, LineInfo>) {
  const cart = useCart()
  const lines = cart.lines.flatMap(l => (lookup[l.id] ? [{ ...l, ...lookup[l.id], total: lookup[l.id].price * l.qty }] : []))
  const gone = cart.lines.filter(l => !lookup[l.id] || lookup[l.id].soldOut)
  const subtotal = lines.reduce((t, l) => t + l.total, 0)
  const full = lines.reduce((t, l) => t + (l.was ?? l.price) * l.qty, 0)
  // Whole pesewas, so sums like 0.1 + 0.2 never show or send a stray fraction.
  const round = (n: number) => Math.round(n * 100) / 100
  return { cart, lines, gone, subtotal: round(subtotal), full: round(full), saved: round(full - subtotal) }
}

const Empty = () => (
  <div>
    <p className="mb-4">Your cart is empty.</p>
    <Link href="/shop" className="btn-dark">Shop all perfumes</Link>
  </div>
)

export function CartView({ lookup }: { lookup: Record<string, LineInfo> }) {
  const { cart, lines, gone, subtotal, saved } = useLines(lookup)
  if (!cart.ready) return <p>Loading your cart…</p>
  if (cart.lines.length === 0) return <Empty />

  return (
    <div className="flex flex-col items-start gap-8 lg:flex-row">
      <ul className="w-full min-w-0 flex-1 divide-y divide-line border-y border-line">
        {lines.map(l => (
          <li key={l.id} className="flex gap-3.5 py-4">
            <Niche src={l.image} alt={l.name} tone={l.tone} className="h-[104px] w-[82px] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap justify-between gap-x-3">
                <Link href={l.href} className="font-display text-[23px] font-semibold">{l.name}</Link>
                <strong>{ghs(l.total)}</strong>
              </div>
              <p className="text-[13px] text-ink-500">{l.size}{l.soldOut && <b className="text-bad">, sold out: remove it to continue</b>}</p>
              <div className="mt-2 flex items-center gap-1.5">
                <button aria-label={`One less ${l.name}`} className="h-11 w-11 rounded-full border border-line-strong bg-white" onClick={() => cart.setQty(l.id, l.qty - 1)}>−</button>
                <span className="w-6 text-center font-bold">{l.qty}</span>
                <button aria-label={`One more ${l.name}`} className="h-11 w-11 rounded-full border border-line-strong bg-white" onClick={() => cart.setQty(l.id, l.qty + 1)}>+</button>
                <button className="ml-2.5 min-h-[44px] text-gold-700 underline" onClick={() => cart.setQty(l.id, 0)}>Remove</button>
              </div>
            </div>
          </li>
        ))}
        {gone.filter(g => !lookup[g.id]).map(g => (
          <li key={g.id} className="flex items-center justify-between gap-3 py-4">
            <span>A perfume in your cart is no longer sold.</span>
            <button className="min-h-[44px] text-gold-700 underline" onClick={() => cart.setQty(g.id, 0)}>Remove</button>
          </li>
        ))}
      </ul>
      <div className="panel w-full lg:w-80">
        <div className="flex justify-between text-lg"><span>Subtotal</span><strong>{ghs(subtotal)}</strong></div>
        {saved > 0 && <p className="mt-1 font-bold text-bad">You save {ghs(saved)} with the promo.</p>}
        <p className="mb-4 mt-1.5 text-[13px] text-ink-500">Any delivery fee is added at checkout.</p>
        {gone.length === 0
          ? <Link href="/checkout" className="btn-dark w-full">Check out</Link>
          : <button disabled className="btn-dark w-full">Check out</button>}
        <Link href="/shop" className="mt-2 flex min-h-[48px] items-center justify-center font-semibold text-gold-700">Keep shopping</Link>
      </div>
    </div>
  )
}

export function CheckoutForm({ lookup, zones, pickupAt, canPay, momo }: {
  lookup: Record<string, LineInfo>; zones: Zone[]; pickupAt: string | null; canPay: boolean; momo: Momo | null
}) {
  const { cart, lines, gone, subtotal, full, saved } = useLines(lookup)
  const [state, action, busy] = useActionState(placeOrder, { error: null })
  const [mode, setMode] = useState<'delivery' | 'pickup'>(zones.length ? 'delivery' : 'pickup')
  const [zoneId, setZoneId] = useState(zones[0]?.id ?? '')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [choice, setChoice] = useState<'online' | 'delivery'>(canPay ? 'online' : 'delivery')
  // Pay on delivery only goes with delivery; picking up is paid online.
  const pay = mode === 'delivery' ? choice : 'online'
  const payable = pay === 'delivery' || canPay
  const fee = mode === 'delivery' ? zones.find(z => z.id === zoneId)?.fee ?? 0 : 0

  if (!cart.ready) return <p>Loading your cart…</p>
  if (cart.lines.length === 0) return <Empty />

  const option = 'cursor-pointer rounded-2xl border border-line-strong p-4 has-[:checked]:border-2 has-[:checked]:border-ink has-[:checked]:bg-white'

  return (
    <form action={action} className="flex flex-col items-start gap-8 lg:flex-row">
      <input type="hidden" name="expected" value={Math.round((subtotal + fee) * 100) / 100} />
      <input type="hidden" name="items" value={JSON.stringify(lines.map(l => ({ variant_id: l.id, qty: l.qty })))} />
      <div className="flex w-full min-w-0 flex-1 flex-col gap-7">
        <fieldset className="flex flex-col gap-3">
          <legend className="h-section mb-3">Your details</legend>
          <label className="flex flex-col gap-1 font-semibold">Name
            <input className="field" name="name" autoComplete="name" required maxLength={80} value={name} onChange={e => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">Phone number
            <input className="field" name="phone" inputMode="tel" autoComplete="tel" required placeholder="024 000 0000" maxLength={20} value={phone} onChange={e => setPhone(e.target.value)} />
          </label>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="h-section mb-3">How do you want it?</legend>
          <div className={`grid gap-3 ${zones.length ? 'grid-cols-2' : ''}`}>
            {zones.length > 0 && (
              <label className={option}>
                <input type="radio" className="sr-only" name="fulfilment" value="delivery" checked={mode === 'delivery'} onChange={() => setMode('delivery')} />
                <b>Delivery</b><br /><span className="text-[13px]">To your door</span>
              </label>
            )}
            <label className={option}>
              <input type="radio" className="sr-only" name="fulfilment" value="pickup" checked={mode === 'pickup'} onChange={() => setMode('pickup')} />
              <b>Pick up</b><br /><span className="text-[13px]">Free, {pickupAt ? `at ${pickupAt}` : 'at the shop'}</span>
            </label>
          </div>
          {mode === 'delivery' && (
            <>
              <label className="flex flex-col gap-1 font-semibold">Your area
                <select className="field" name="zone" value={zoneId} onChange={e => setZoneId(e.target.value)}>
                  {zones.map(z => <option key={z.id} value={z.id}>{z.name}: {ghs(z.fee)}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 font-semibold">Street, house or landmark
                <input className="field" name="address" autoComplete="street-address" required maxLength={200} value={address} onChange={e => setAddress(e.target.value)} />
              </label>
            </>
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="h-section mb-3">How will you pay?</legend>
          <input type="hidden" name="pay" value={pay} />
          <div className="grid gap-3 sm:grid-cols-2">
            {canPay && (
              <label className={option}>
                <input type="radio" className="sr-only" name="choice" checked={pay === 'online'} onChange={() => setChoice('online')} />
                <b>Pay now</b><br /><span className="text-[13px]">Mobile Money, on Paystack&apos;s secure page</span>
              </label>
            )}
            {mode === 'delivery' && (
              <label className={option}>
                <input type="radio" className="sr-only" name="choice" checked={pay === 'delivery'} onChange={() => setChoice('delivery')} />
                <b>Pay on delivery</b><br /><span className="text-[13px]">{momo ? 'Mobile Money or cash, when it arrives' : 'Cash, when it arrives'}</span>
              </label>
            )}
          </div>
          {pay === 'delivery' && momo && <MomoDetails momo={momo} amount={subtotal + fee} />}
        </fieldset>
      </div>

      <div className="panel w-full lg:w-96">
        <h2 className="mb-3 font-display text-[28px] font-semibold">Your order</h2>
        {lines.map(l => (
          <div key={l.id} className="flex justify-between gap-3 py-1.5"><span>{l.qty} × {l.name}, {l.size}</span><span>{ghs((l.was ?? l.price) * l.qty)}</span></div>
        ))}
        <div className="mt-2 flex justify-between border-t border-line pt-3"><span>Subtotal</span><span>{ghs(full)}</span></div>
        {saved > 0 && <div className="flex justify-between font-bold text-bad"><span>Promo discount</span><span>-{ghs(saved)}</span></div>}
        <div className="flex justify-between pb-2.5"><span>Delivery</span><span>{fee ? ghs(fee) : 'Free'}</span></div>
        <div className="flex justify-between border-t border-line pt-3 text-[22px] font-bold"><span>Total</span><span>{ghs(subtotal + fee)}</span></div>
        {gone.length > 0 && <p role="alert" className="mt-3 font-semibold text-bad">Something in your cart has sold out. <Link href="/cart" className="underline">Fix your cart</Link></p>}
        {state.error && <p role="alert" className="mt-3 font-semibold text-bad">{state.error}</p>}
        {!payable && <p role="alert" className="mt-3 font-semibold text-bad">Online payment is not switched on yet{zones.length > 0 && '. Choose delivery to pay when it arrives'}.</p>}
        <button className="btn-pay mt-4 min-h-[54px] w-full" disabled={busy || !payable || gone.length > 0 || lines.length === 0}>
          {busy ? (pay === 'online' ? 'Opening payment…' : 'Placing your order…')
            : pay === 'online' ? `Pay ${ghs(subtotal + fee)} with Mobile Money` : `Place order, pay ${ghs(subtotal + fee)} on delivery`}
        </button>
        <p className="mt-2 text-center text-[13px] text-ink-500">{pay === 'online' ? 'You pay on Paystack’s secure page (MTN, Telecel or AT), then come back here.' : 'You pay nothing now. We may call to confirm before we send it.'}</p>
      </div>
    </form>
  )
}
