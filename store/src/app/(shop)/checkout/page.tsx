import type { Metadata } from 'next'
import { Closed } from '../../../components/closed'
import { getShopState } from '../../../lib/open'
import { CheckoutForm } from '../../../components/checkout'
import { getProducts, lineLookup } from '../../../lib/catalog'
import { env } from '../../../lib/env'
import { getShop, getZones } from '../../../lib/shop'

export const metadata: Metadata = { title: 'Checkout' }

export default async function CheckoutPage() {
  if (!(await getShopState()).visible) return <Closed />
  const [products, zones, shop] = await Promise.all([getProducts(), getZones(), getShop()])
  return (
    <div className="mx-auto max-w-5xl px-5 pb-16 pt-8">
      <h1 className="h-page mb-5">Checkout</h1>
      <CheckoutForm lookup={lineLookup(products)} zones={zones} pickupAt={shop.address} canPay={!!env.paystackKey()} momo={shop.momo} />
    </div>
  )
}
