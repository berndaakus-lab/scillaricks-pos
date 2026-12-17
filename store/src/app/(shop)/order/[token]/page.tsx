import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { MomoDetails } from '../../../../components/momo'
import { OrderWatch } from '../../../../components/order-watch'
import { rpc } from '../../../../lib/db'
import { ghs, whatsapp } from '../../../../lib/format'
import { confirmPayment, orderByToken } from '../../../../lib/orders'
import { getShop } from '../../../../lib/shop'

export const metadata: Metadata = { title: 'Your order', robots: { index: false } }

export default async function OrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  let order = await orderByToken(token)
  if (!order) notFound()

  // Ask Paystack first, then give up on the hold: a payment that just went through must count.
  if (order.status === 'pending' || order.status === 'expired') {
    try {
      await confirmPayment(order.reference)
    } catch (err) {
      console.error('[order] verify:', err instanceof Error ? err.message : err)
    }
    await rpc('web_expire_orders')
    order = (await orderByToken(token))!
  }

  const shop = await getShop()
  const o = order
  const title = {
    pending: 'Waiting for your payment', cod: 'Thank you, we have your order', cod_out: 'Your order is on the way', paid: 'Thank you, your order is paid', ready: o.fulfilment === 'pickup' ? 'Your order is ready to pick up' : 'Your order is on the way',
    completed: 'Order completed', cancelled: 'This order was cancelled', expired: 'This order was not paid in time', problem: 'We need to talk to you about this order',
  }[o.status]
  const onDelivery = o.pay_method === 'delivery'
  const steps = onDelivery
    ? ['Order received', 'On the way to you', 'Delivered and paid']
    : ['Order received', 'Payment confirmed', o.fulfilment === 'pickup' ? 'Ready for pick up' : 'On the way to you', 'Completed']
  const reached = ({ pending: 0, cod: 0, cod_out: 1, paid: 1, ready: 2, completed: onDelivery ? 2 : 3 } as Partial<Record<typeof o.status, number>>)[o.status]
  const owes = o.status === 'cod' || o.status === 'cod_out'

  return (
    <div className="mx-auto max-w-xl px-5 pb-16 pt-12 text-center">
      <OrderWatch token={o.token} status={o.status} />
      <h1 className="h-page">{title}</h1>
      <p className="mt-2">Order W-{o.number}, total <strong>{ghs(o.total)}</strong></p>
      {owes && (
        <div className="mt-4">
          <p className="mb-3 text-ink-500">Pay when it arrives{shop.momo ? ', by Mobile Money or in cash' : ' in cash'}.</p>
          {shop.momo && <MomoDetails momo={shop.momo} amount={o.total} reference={`W-${o.number}`} />}
        </div>
      )}
      {o.status === 'pending' && (
        <>
          <p className="mt-2 text-ink-500">Approve the prompt on your phone. This page updates by itself.</p>
          {o.pay_url && <a href={o.pay_url} className="btn-pay mt-4">Pay now</a>}
        </>
      )}
      {o.status === 'expired' && <><p className="mt-2 text-ink-500">Nothing was taken. Your cart is still here if you want to try again.</p><Link href="/cart" className="btn-dark mt-4">Back to cart</Link></>}
      {o.status === 'problem' && <p className="mt-2 text-ink-500">Your payment arrived but we could not complete the order. We will call you to sort it out or send the money back.</p>}

      {reached !== undefined && (
        <ol className="mx-auto mt-7 max-w-xs text-left">
          {steps.map((s, i) => <li key={s} aria-current={i === reached ? 'step' : undefined} className={`border-b border-line py-3 last:border-0 ${i <= reached ? 'font-bold text-ok' : 'text-ink-500'}`}>{s}</li>)}
        </ol>
      )}

      <ul className="panel mt-7 text-left">
        {o.lines.map(l => <li key={`${l.product_name}-${l.size_label}`} className="flex justify-between gap-3 py-1"><span>{l.qty} × {l.product_name}, {l.size_label}</span><span>{ghs(l.qty * l.unit_price)}</span></li>)}
        {Number(o.discount ?? 0) > 0 && <li className="flex justify-between border-t border-line pt-2 font-bold text-bad"><span>Promo discount</span><span>-{ghs(o.discount!)}</span></li>}
        {Number(o.delivery_fee) > 0 && <li className="flex justify-between border-t border-line pt-2"><span>Delivery, {o.zone_name}</span><span>{ghs(o.delivery_fee)}</span></li>}
      </ul>
      <p className="mt-4 text-[13px] text-ink-500">Keep this page&apos;s link to check on your order.</p>
      {shop.whatsapp && <a className="mt-3 inline-block font-semibold underline" href={whatsapp(shop.whatsapp, `Hello, about my order W-${o.number}.`)} target="_blank" rel="noopener noreferrer">Ask about this order on WhatsApp</a>}
      <div><Link href="/shop" className="btn-outline mt-5">Continue shopping</Link></div>
    </div>
  )
}
