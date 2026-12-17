import type { Metadata } from 'next'
import { CartView } from '../../../components/checkout'
import { getProducts, lineLookup } from '../../../lib/catalog'

export const metadata: Metadata = { title: 'Your cart' }

export default async function CartPage() {
  return (
    <div className="mx-auto max-w-5xl px-5 pb-16 pt-8">
      <h1 className="h-page mb-5">Your cart</h1>
      <CartView lookup={lineLookup(await getProducts())} />
    </div>
  )
}
