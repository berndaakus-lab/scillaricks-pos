import type { Metadata } from 'next'
import Link from 'next/link'
import { Closed } from '../../../components/closed'
import { getShopState } from '../../../lib/open'
import { PromoPicture } from '../../../components/promo-picture'
import { ProductGrid } from '../../../components/product'
import { getProducts, groupsOf } from '../../../lib/catalog'

export const metadata: Metadata = { title: 'Shop' }

type Search = { show?: string; q?: string; sort?: string }

export default async function Shop({ searchParams }: { searchParams: Promise<Search> }) {
  if (!(await getShopState()).visible) return <Closed />
  const sp = await searchParams
  const q = String(sp.q ?? '').trim().slice(0, 60)
  const sort = sp.sort === 'low' || sp.sort === 'high' ? sp.sort : ''
  const all = await getProducts()
  const groups = groupsOf(all)
  const active = groups.find(g => g.key === sp.show)
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)

  const list = all
    .filter(p => !active || active.test(p))
    .filter(p => words.every(w => `${p.name} ${p.brand ?? ''} ${p.category?.name ?? ''}`.toLowerCase().includes(w)))
  if (sort) {
    const price = (p: (typeof all)[number]) => Math.min(...p.sizes.map(s => s.price))
    list.sort((a, b) => Number(a.soldOut) - Number(b.soldOut) || (sort === 'low' ? price(a) - price(b) : price(b) - price(a)))
  }

  const href = (show?: string) => {
    const s = new URLSearchParams({ ...(show && { show }), ...(q && { q }), ...(sort && { sort }) }).toString()
    return s ? `/shop?${s}` : '/shop'
  }

  return (
    <div className="mx-auto max-w-6xl px-5 pb-14 pt-8">
      <PromoPicture boxed />
      <h1 className="h-page mb-4">{active ? active.label : 'All perfumes'}</h1>
      <form action="/shop" role="search" className="flex flex-wrap gap-3">
        {active && <input type="hidden" name="show" value={active.key} />}
        <input type="search" name="q" key={`q-${q}`} defaultValue={q} aria-label="Search perfumes" placeholder="Search by name or brand" className="field flex-[1_1_240px] !w-auto !rounded-full" />
        <select name="sort" key={`sort-${sort}`} defaultValue={sort} aria-label="Sort by" className="field !w-auto !rounded-full">
          <option value="">Newest first</option>
          <option value="low">Price: low to high</option>
          <option value="high">Price: high to low</option>
        </select>
        <button className="btn-dark">Search</button>
      </form>
      <nav aria-label="Filter" className="my-4 flex flex-wrap gap-2">
        <Link href={href()} className="chip" data-on={!active}>All</Link>
        {groups.map(g => <Link key={g.key} href={href(g.key)} className="chip" data-on={active?.key === g.key}>{g.label}</Link>)}
      </nav>
      {list.length ? <ProductGrid products={list} /> : <p className="py-10 text-center">Nothing matches that. <Link href="/shop" className="font-semibold underline">See all perfumes</Link></p>}
    </div>
  )
}
