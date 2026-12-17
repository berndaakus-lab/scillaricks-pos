import type { Metadata } from 'next'
import Link from 'next/link'
import { PaymentForm, SubmitButton } from '../../components/manage'
import { StaffNav } from '../../components/staff-nav'
import { db, must, rpc } from '../../lib/db'
import { ghs, whatsapp } from '../../lib/format'
import { getShopState } from '../../lib/open'
import { ORDER_SELECT, type Order, type OrderStatus } from '../../lib/orders'
import { getShop } from '../../lib/shop'
import { requireStaff } from '../../lib/staff'
import { advanceOrder, cancelOrder, setShopOpen } from './actions'

export const metadata: Metadata = { title: 'Online orders', robots: { index: false } }

const TABS: Record<string, { label: string; statuses: OrderStatus[] }> = {
  todo: { label: 'To do', statuses: ['cod', 'cod_out', 'paid', 'ready', 'problem'] },
  pending: { label: 'Waiting for payment', statuses: ['pending'] },
  done: { label: 'Finished', statuses: ['completed', 'cancelled', 'expired'] },
}
const LABEL: Record<OrderStatus, string> = {
  pending: 'Not paid yet', cod: 'Pay on delivery, not sent yet', cod_out: 'Sent out, money not received', paid: 'Paid', ready: 'Ready / on the way', completed: 'Completed', cancelled: 'Cancelled', expired: 'Not paid in time', problem: 'Needs a refund or call',
}

type Row = Order & { sale: { status: string; receipt_no: string | null } | null }

export default async function Orders({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const staff = await requireStaff()
  const sp = await searchParams
  const tab = sp.tab && Object.hasOwn(TABS, sp.tab) ? sp.tab : 'todo'
  await rpc('web_expire_orders')
  const [shop, state] = await Promise.all([getShop(), getShopState()])
  const orders = must(await db().from('web_orders')
    .select(`${ORDER_SELECT}, sale:sales(status, receipt_no)`)
    .in('status', TABS[tab].statuses)
    .order('created_at', { ascending: tab === 'todo' })
    .limit(100)) as unknown as Row[]

  return (
    <>
      <StaffNav on="/manage" name={staff.name} />
      <main className="mx-auto max-w-4xl px-4 pb-16 pt-6">
        <section aria-label="Shop on or off" className={`panel mb-6 flex flex-wrap items-center justify-between gap-3 ${state.open ? '!border-ok' : '!border-bad'}`}>
          {state.ready ? (
            <>
              <div>
                <p className={`text-lg font-bold ${state.open ? 'text-ok' : 'text-bad'}`}>The shop is {state.open ? 'ON' : 'OFF'}</p>
                <p className="text-[13px] text-ink-500">
                  {state.open ? 'Customers can see it and order.' : 'Customers see “Opening soon” and cannot order. You can still browse it while signed in.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/" className="btn-outline">View shop</Link>
                <form action={setShopOpen}>
                  <input type="hidden" name="open" value={state.open ? '0' : '1'} />
                  <SubmitButton className={state.open ? 'btn-outline' : 'btn-pay'}
                    confirm={state.open ? 'Turn the shop off? Customers will not be able to see it or order.' : 'Turn the shop on? Anyone can then see it and order.'}>
                    {state.open ? 'Turn shop off' : 'Turn shop on'}
                  </SubmitButton>
                </form>
              </div>
            </>
          ) : (
            <p className="font-semibold text-bad">The shop is off. To use the on/off switch, run store/supabase/web_store.sql in Supabase again.</p>
          )}
        </section>
        <h1 className="h-section">Online orders</h1>
        <nav aria-label="Order lists" className="my-4 flex flex-wrap gap-2">
          {Object.entries(TABS).map(([k, t]) => <Link key={k} href={`/manage?tab=${k}`} className="chip" data-on={k === tab}>{t.label}</Link>)}
        </nav>
        {orders.length === 0 && <p>No orders here.</p>}
        <ul className="flex flex-col gap-4">
          {orders.map(o => {
            const voided = o.sale?.status === 'voided' && o.status !== 'cancelled'
            return (
              <li key={o.id} className="panel">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-display text-[26px] font-semibold">W-{o.number}, {o.customer_name}</h2>
                  <strong className="text-lg">{ghs(o.total)}</strong>
                </div>
                <p className={`font-semibold ${o.status === 'problem' || voided ? 'text-bad' : 'text-ok'}`}>{voided ? 'Sale was voided on the till' : LABEL[o.status]}</p>
                <p className="text-[13px] text-ink-500">
                  {new Date(o.created_at).toLocaleString('en-GB', { timeZone: 'Africa/Accra', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  {o.sale?.receipt_no && `, receipt ${o.sale.receipt_no}`}
                </p>
                {o.problem && <p className="mt-2 font-semibold text-bad">{o.problem} Paystack reference: <span className="break-all">{o.reference}</span></p>}
                <p className="mt-2">
                  <a className="font-semibold underline" href={`tel:${o.phone}`}>{o.phone}</a>
                  {' '}
                  <a className="ml-3 underline" href={whatsapp(o.phone, `Hello ${o.customer_name}, about your order W-${o.number}.`)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                </p>
                <p>{o.fulfilment === 'pickup' ? 'Picking up at the shop' : `Deliver to ${o.zone_name}: ${o.address}`}</p>
                <ul className="mt-2 border-t border-line pt-2">
                  {o.lines.map(l => <li key={`${l.product_name}-${l.size_label}`}>{l.qty} × {l.product_name}, {l.size_label}</li>)}
                  {Number(o.discount ?? 0) > 0 && <li className="text-bad">Promo discount -{ghs(o.discount!)}</li>}
                  {Number(o.delivery_fee) > 0 && <li className="text-ink-500">Delivery fee {ghs(o.delivery_fee)}</li>}
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  {o.status === 'cod' && (
                    <form action={advanceOrder}>
                      <input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="cod_out" />
                      <SubmitButton className="btn-dark">Sent out</SubmitButton>
                    </form>
                  )}
                  {o.status === 'paid' && !voided && (
                    <form action={advanceOrder}>
                      <input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="ready" />
                      <SubmitButton className="btn-dark">{o.fulfilment === 'pickup' ? 'Ready for pick up' : 'Sent out'}</SubmitButton>
                    </form>
                  )}
                  {(o.status === 'paid' || o.status === 'ready') && !voided && (
                    <form action={advanceOrder}>
                      <input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="completed" />
                      <SubmitButton className="btn-gold">Completed</SubmitButton>
                    </form>
                  )}
                  {!['cancelled', 'expired'].includes(o.status) && (
                    <form action={cancelOrder}>
                      <input type="hidden" name="id" value={o.id} />
                      <SubmitButton className="btn-outline" confirm={['pending', 'cod', 'cod_out'].includes(o.status)
                        ? `Cancel order W-${o.number}? The stock goes back.`
                        : `Cancel order W-${o.number}? The stock goes back. The money is NOT returned: send the refund from your Paystack dashboard.`}>
                        Cancel order
                      </SubmitButton>
                    </form>
                  )}
                </div>
                {(o.status === 'cod' || o.status === 'cod_out') && <PaymentForm id={o.id} total={ghs(o.total)} momo={!!shop.momo} />}
              </li>
            )
          })}
        </ul>
      </main>
    </>
  )
}
