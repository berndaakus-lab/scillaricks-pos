'use client'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { useCart } from './cart'

/** While payment is pending: look again every few seconds. Once the order is placed: empty the cart, one time only. */
export function OrderWatch({ token, status }: { token: string; status: string }) {
  const router = useRouter()
  const { ready, clear } = useCart()

  useEffect(() => {
    if (status !== 'pending') return
    let tries = 0
    const timer = setInterval(() => { if (++tries > 36) clearInterval(timer); else router.refresh() }, 5000)
    return () => clearInterval(timer)
  }, [status, router])

  useEffect(() => {
    if (!ready || !['cod', 'cod_out', 'paid', 'ready', 'completed'].includes(status)) return
    try {
      const key = `sc-done-${token}`
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
    } catch { /* private mode */ }
    clear()
  }, [ready, status, token, clear])

  return null
}
