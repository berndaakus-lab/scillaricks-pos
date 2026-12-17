'use client'
import Link from 'next/link'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'

/** Only size ids and quantities are kept on the phone. Names and prices always come from the server. */
export type CartLine = { id: string; qty: number }

type Cart = {
  lines: CartLine[]
  ready: boolean              // false until the saved cart has been read
  add: (id: string, qty?: number, name?: string) => void
  setQty: (id: string, qty: number) => void
  clear: () => void
  added: string | null
}

const KEY = 'sc-cart'
const MAX = 10
const Ctx = createContext<Cart | null>(null)

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([])
  const [ready, setReady] = useState(false)
  const [added, setAdded] = useState<string | null>(null)

  useEffect(() => {
    const read = () => {
      try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]')
        if (Array.isArray(saved)) setLines(saved.filter(l => typeof l?.id === 'string' && l.qty > 0))
      } catch { /* private mode or a damaged value: start empty */ }
    }
    read()
    setReady(true)
    window.addEventListener('storage', read) // another tab changed it
    return () => window.removeEventListener('storage', read)
  }, [])

  const value = useMemo<Cart>(() => {
    const save = (next: CartLine[]) => {
      try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* cart lasts only for this visit */ }
      return next
    }
    return {
      lines, ready, added,
      add: (id, qty = 1, name) => {
        setLines(prev => {
          const hit = prev.find(l => l.id === id)
          return save(hit
            ? prev.map(l => l.id === id ? { id, qty: Math.min(MAX, l.qty + qty) } : l)
            : [...prev, { id, qty: Math.min(MAX, qty) }])
        })
        if (name) setAdded(name)
      },
      setQty: (id, qty) => setLines(prev => save(qty < 1 ? prev.filter(l => l.id !== id) : prev.map(l => l.id === id ? { id, qty: Math.min(MAX, qty) } : l))),
      clear: () => { setAdded(null); setLines(save([])) },
    }
  }, [lines, ready, added])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useCart(): Cart {
  const c = useContext(Ctx)
  if (!c) throw new Error('CartProvider is missing')
  return c
}

export function CartButton() {
  const { lines } = useCart()
  const count = lines.reduce((n, l) => n + l.qty, 0)
  return (
    <Link href="/cart" className="order-2 flex min-h-[44px] items-center gap-2 rounded-full border border-gold-800 px-3.5 font-semibold text-gold-200">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 8h14l-1 13H6L5 8z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>
      Cart ({count})
    </Link>
  )
}

export function AddedNotice() {
  const { added } = useCart()
  if (!added) return null
  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-3 bg-ok px-5 py-2 text-ivory">
      <span>{added} is in your cart.</span>
      <Link href="/cart" className="inline-flex min-h-[44px] items-center rounded-full bg-ivory px-4 font-bold text-ok">View cart and pay</Link>
    </div>
  )
}
