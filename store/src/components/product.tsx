'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useCart } from './cart'
import { Niche } from './niche'
import { ghs } from '../lib/format'
import type { Product, Size } from '../lib/catalog'

const stockOf = (s: Size) =>
  s.soldOut ? { text: 'Sold out', cls: 'text-ink-500' }
    : s.left ? { text: `Only ${s.left} left`, cls: 'text-warn' }
      : { text: 'In stock', cls: 'text-ok' }

/** Turns green and says "Added" for a moment, right under the finger that tapped it. */
function AddButton({ onAdd, className = '', disabled, children }: {
  onAdd: () => void; className?: string; disabled?: boolean; children: React.ReactNode
}) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => setDone(false), 1500)
    return () => clearTimeout(timer)
  }, [done])

  return (
    <button disabled={disabled} className={`${done ? 'btn-pay' : 'btn-dark'} active:scale-95 ${className}`} onClick={() => { onAdd(); setDone(true) }}>
      {done ? '✓ Added' : children}
    </button>
  )
}

const percentOff = (s: Size) => (s.was ? Math.round((1 - s.price / s.was) * 100) : 0)

/** The old price struck through, when a promo is on. */
function Was({ size }: { size: Size }) {
  if (!size.was) return null
  return <><s className="mr-1.5 font-normal text-ink-500">{ghs(size.was)}</s></>
}

export function ProductCard({ p, eager }: { p: Product; eager?: boolean }) {
  const { add } = useCart()
  const first = p.sizes.find(s => !s.soldOut) ?? p.sizes[0]
  const cheapest = p.sizes.reduce((a, b) => (b.price < a.price ? b : a))
  const stock = p.soldOut ? { text: 'Sold out', cls: 'text-ink-500' } : stockOf(first)

  return (
    <div className="flex flex-col gap-2.5">
      <Link href={p.href} className="flex flex-1 flex-col rounded-lg">
        <Niche src={p.thumb} alt={p.name} tone={p.tone} dim={p.soldOut} eager={eager} className="aspect-[4/5] w-full" />
        <span className="mt-3 font-display text-[23px] font-semibold leading-tight">{p.name}</span>
        {p.brand && <span className="text-[13px] text-ink-500">{p.brand}</span>}
        <span className="mt-1 font-bold">
          {p.sizes.length > 1 ? <>From {ghs(cheapest.price)}</> : <>{ghs(first.price)}{!first.was && `, ${first.label}`}</>}
        </span>
        {!!cheapest.was && (
          <span className="text-[13px]">
            <Was size={p.sizes.length > 1 ? cheapest : first} />
            <span className="font-bold text-bad">{percentOff(cheapest)}% off</span>
            {p.sizes.length === 1 && `, ${first.label}`}
          </span>
        )}
        {p.sizes.length === 1 && <span className={`text-[13px] font-semibold ${stock.cls}`}>{stock.text}</span>}
      </Link>
      {p.soldOut ? <button disabled className="btn-outline">Sold out</button>
        : p.sizes.length > 1 ? <Link href={p.href} className="btn-dark">Choose size</Link>
          : <AddButton onAdd={() => add(first.id, 1, p.name)}>Add to cart</AddButton>}
    </div>
  )
}

export function ProductGrid({ products }: { products: Product[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4">
      {products.map((p, i) => <ProductCard key={p.id} p={p} eager={i < 4} />)}
    </div>
  )
}

export function BuyBox({ p }: { p: Product }) {
  const router = useRouter()
  const { add } = useCart()
  const [sizeId, setSizeId] = useState((p.sizes.find(s => !s.soldOut) ?? p.sizes[0]).id)
  const [qty, setQty] = useState(1)
  const size = p.sizes.find(s => s.id === sizeId) ?? p.sizes[0]
  const stock = stockOf(size)

  return (
    <div>
      <p className="mt-4 text-[30px] font-bold"><Was size={size} />{ghs(size.price)}</p>
      {!!size.was && <p className="font-bold text-bad">{percentOff(size)}% off</p>}
      <p className={`font-semibold ${stock.cls}`}>{stock.text}</p>

      <p className="mb-2 mt-5 font-semibold">Size</p>
      <div className="flex flex-wrap gap-2.5">
        {p.sizes.map(s => (
          <button key={s.id} onClick={() => { setSizeId(s.id); setQty(1) }} aria-pressed={s.id === sizeId} data-on={s.id === sizeId} className="chip">
            {s.label}, {ghs(s.price)}
          </button>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-full border border-line-strong bg-white">
          <button aria-label="One less" className="h-[50px] w-12 text-xl" onClick={() => setQty(q => Math.max(1, q - 1))}>−</button>
          <span className="w-7 text-center font-bold">{qty}</span>
          <button aria-label="One more" className="h-[50px] w-12 text-xl" onClick={() => setQty(q => Math.min(10, q + 1))}>+</button>
        </div>
        <AddButton key={size.id} className="min-h-[52px] flex-1" disabled={size.soldOut} onAdd={() => add(size.id, qty, p.name)}>
          {size.soldOut ? 'Sold out' : 'Add to cart'}
        </AddButton>
      </div>
      {!size.soldOut && (
        <button className="btn-gold mt-3 min-h-[52px] w-full" onClick={() => { add(size.id, qty); router.push('/checkout') }}>Buy now</button>
      )}
    </div>
  )
}
