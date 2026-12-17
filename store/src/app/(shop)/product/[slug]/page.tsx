import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Closed } from '../../../../components/closed'
import { getShopState } from '../../../../lib/open'
import { Niche } from '../../../../components/niche'
import { BuyBox, ProductGrid } from '../../../../components/product'
import { getProducts } from '../../../../lib/catalog'

type Props = { params: Promise<{ slug: string }> }

// The address ends in the first 8 characters of the product's id, so renaming never breaks a shared link.
async function find(params: Props['params']) {
  const key = (await params).slug.slice(-8)
  const products = await getProducts()
  return { product: products.find(p => p.id.startsWith(key)), products }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!(await getShopState()).visible) return { title: 'Opening soon' }
  const { product } = await find(params)
  if (!product) return { title: 'Perfume not found' }
  return { title: product.name, openGraph: { title: product.name, ...(product.image && { images: [product.image] }) } }
}

export default async function ProductPage({ params }: Props) {
  if (!(await getShopState()).visible) return <Closed />
  const { product: p, products } = await find(params)
  if (!p) notFound()
  const kind = [p.brand, p.category?.name, p.gender && p.category?.name.toLowerCase() !== p.gender ? (p.gender === 'unisex' ? 'Unisex' : `For ${p.gender}`) : null].filter(Boolean).join(', ')
  const related = products.filter(x => x.id !== p.id && !x.soldOut).slice(0, 4)
  const rows: [string, string][] = [
    ['Delivery or pick up', 'The delivery fee depends on your area. Picking up at the shop is free.'],
    ['Payment', 'Pay online with Mobile Money, or pay when it is delivered.'],
  ]

  return (
    <div className="mx-auto max-w-5xl px-5 pb-14 pt-4">
      <Link href="/shop" className="inline-flex min-h-[44px] items-center font-semibold text-gold-700 underline">All perfumes</Link>
      <div className="mt-2 grid gap-8 md:grid-cols-2 md:gap-10">
        <Niche src={p.image} alt={p.name} tone={p.tone} dim={p.soldOut} eager className="mx-auto aspect-[4/5] w-full max-w-[260px] sm:max-w-sm md:max-w-none" />
        <div>
          <h1 className="font-display text-[clamp(42px,6vw,60px)] font-semibold leading-none">{p.name}</h1>
          {kind && <p className="mt-1.5 text-ink-500">{kind}</p>}
          <BuyBox key={p.id} p={p} />
          {p.description && <p className="mt-6 max-w-prose whitespace-pre-line">{p.description}</p>}
          <div className="mt-6 border-t border-line">
            {rows.map(([t, d]) => <div key={t} className="border-b border-line py-3.5"><strong>{t}</strong><br /><span className="text-ink-500">{d}</span></div>)}
          </div>
        </div>
      </div>
      {related.length > 0 && (
        <section className="mt-14">
          <h2 className="h-section mb-5">You may also like</h2>
          <ProductGrid products={related} />
        </section>
      )}
    </div>
  )
}
