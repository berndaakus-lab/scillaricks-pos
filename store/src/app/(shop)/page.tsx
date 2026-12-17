import Link from 'next/link'
import { Closed } from '../../components/closed'
import { getShopState } from '../../lib/open'
import { PromoPicture } from '../../components/promo-picture'
import { Niche } from '../../components/niche'
import { ProductGrid } from '../../components/product'
import { getProducts, groupsOf } from '../../lib/catalog'

const HERO_HEIGHTS = ['h-[220px] lg:h-[320px]', 'h-[290px] lg:h-[430px] border-t-[3px] border-gold', 'h-[250px] lg:h-[370px]']

export default async function Home() {
  if (!(await getShopState()).visible) return <Closed />
  const products = await getProducts()
  const groups = groupsOf(products).slice(0, 4)
  const hero = products.filter(p => p.image && !p.soldOut).slice(0, 3)
  const oils = groupsOf(products).find(g => /oil|attar/i.test(g.label))

  return (
    <>
      <PromoPicture />
      <section className="bg-ink-950 text-ivory">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end gap-8 px-5 pt-10">
          <div className="flex-[1_1_320px] pb-14">
            <h1 className="font-display text-[clamp(46px,7vw,82px)] font-semibold leading-none">Wear a scent people remember</h1>
            <p className="mb-7 mt-5 max-w-md text-[17px] text-[#D9D2BF]">Perfumes and attar oils from our shelf to yours. Order online, then pay with Mobile Money now or on delivery.</p>
            <div className="flex flex-wrap gap-3">
              <Link href="/shop" className="btn-gold min-h-[52px]">Shop all perfumes</Link>
              {oils && <Link href={`/shop?show=${oils.key}`} className="btn min-h-[52px] border border-gold-800 text-gold-200">See attar oils</Link>}
            </div>
          </div>
          {hero.length === 3 ? (
            <div className="grid flex-[1_1_320px] grid-cols-3 items-end gap-3.5">
              {[hero[1], hero[0], hero[2]].map((p, i) => (
                <Link key={p.id} href={p.href} className="block">
                  <Niche src={p.image} alt={p.name} tone={p.tone} eager className={`${HERO_HEIGHTS[i]} !rounded-b-none`} />
                </Link>
              ))}
            </div>
          ) : (
            // until three products have photos, the shop's mark stands in
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/mark.png" alt="" className="mx-auto mb-10 w-56 flex-none" />
          )}
        </div>
      </section>

      {groups.length > 1 && (
        <section className="mx-auto max-w-6xl px-5 pt-12">
          <h2 className="h-section mb-5">Shop by</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {groups.map(g => {
              const first = products.find(p => g.test(p) && p.thumb) ?? products.find(g.test)!
              return (
                <Link key={g.key} href={`/shop?show=${g.key}`} className="block rounded-lg text-center">
                  <Niche src={first.thumb} alt={g.label} tone={first.tone} className="aspect-square w-full" />
                  <span className="mt-2.5 block font-display text-[25px] font-semibold">{g.label}</span>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-5 pb-14 pt-11">
        <h2 className="h-section mb-5">New arrivals</h2>
        {products.length ? <ProductGrid products={products.slice(0, 8)} /> : <p>Our perfumes are coming online soon.</p>}
      </section>

      <section className="bg-paper-2">
        <div className="mx-auto max-w-6xl px-5 py-11">
          <h2 className="h-section mb-5">How ordering works</h2>
          <ol className="grid gap-6 sm:grid-cols-3">
            {[['Add to cart', 'Choose your perfume and size.'], ['Check out', 'Pay now or on delivery. No account needed.'], ['Receive it', 'We deliver, or keep it ready for pick up.']].map(([t, d], i) => (
              <li key={t}><span className="block font-display text-[44px] leading-none text-gold-700">{i + 1}</span><strong>{t}</strong><br />{d}</li>
            ))}
          </ol>
        </div>
      </section>
    </>
  )
}
