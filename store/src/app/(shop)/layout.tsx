import Link from 'next/link'
import { CartBar, CartButton, CartProvider } from '../../components/cart'
import { getProducts, groupsOf } from '../../lib/catalog'
import { getShopState } from '../../lib/open'
import { getPromo } from '../../lib/promo'
import { getShop } from '../../lib/shop'
import { whatsapp } from '../../lib/format'

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const [shop, state] = await Promise.all([getShop(), getShopState()])
  const products = state.visible ? await getProducts() : []
  const promo = state.visible ? await getPromo() : null
  const nav = !state.visible ? [] : [{ href: '/shop', label: 'Shop all' }, ...groupsOf(products).map(g => ({ href: `/shop?show=${g.key}`, label: g.label }))]

  return (
    <CartProvider>
      <div className="flex min-h-dvh flex-col">
        {state.preview && (
          <p className="bg-bad px-4 py-2 text-center text-[13px] font-semibold text-ivory">
            The shop is off: customers see “Opening soon”. You can browse it because you are signed in. <Link href="/manage" className="underline">Switch it on</Link>
          </p>
        )}
        {state.visible && (promo
          ? <Link href="/shop" className="block bg-gold px-4 py-2.5 text-center text-[15px] font-bold text-ink-950">{promo.message}</Link>
          : <p className="bg-gold px-4 py-2 text-center text-[13px] font-semibold text-ink">Pick up at the shop, or have it delivered to your door</p>)}
        <header className="bg-ink-950 text-ivory">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-4 py-2.5">
            <Link href="/" className="flex min-h-[52px] items-center gap-2 rounded-lg text-gold-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/mark.png" alt="" width={40} height={40} className="h-10 w-10 object-contain" />
              <span className="font-display text-[clamp(18px,4.8vw,25px)] font-semibold">{shop.name}</span>
            </Link>
            {state.visible && <CartButton />}
            <nav aria-label="Shop" className="order-3 flex w-full flex-wrap">
              {nav.map(n => <Link key={n.href} href={n.href} className="flex min-h-[44px] items-center rounded-lg px-2 text-[14px] font-medium hover:text-gold-200">{n.label}</Link>)}
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        {state.visible && <CartBar />}
        <footer className="bg-ink-950 text-[#D9D2BF]">
          <div className="mx-auto grid max-w-6xl gap-7 px-5 py-10 sm:grid-cols-2">
            <div>
              <p className="font-display text-2xl font-semibold text-gold-200">{shop.name}</p>
              {shop.address && <p>{shop.address}</p>}
              {shop.phone && <p>{shop.phone}</p>}
            </div>
            {shop.whatsapp && (
              <div>
                <p className="font-bold text-ivory">Questions?</p>
                <a className="underline" href={whatsapp(shop.whatsapp, `Hello ${shop.name}, I have a question.`)} target="_blank" rel="noopener noreferrer">Chat with us on WhatsApp</a>
              </div>
            )}
          </div>
        </footer>
      </div>
    </CartProvider>
  )
}
