import 'server-only'
import { cache } from 'react'
import { db, must } from './db'
import { env } from './env'
import { discounted, getPromo } from './promo'

// Everything here is sent to strangers. Never add cost, stock counts, staff or customer data:
// stock is reduced to "in stock / only N left / sold out".

/** price is what is paid today; was is the till's price when a promo lowers it. */
export type Size = { id: string; label: string; price: number; was: number | null; soldOut: boolean; left: number | null }

export type Product = {
  id: string
  href: string
  name: string
  brand: string | null
  gender: 'women' | 'men' | 'unisex' | null
  category: { id: string; name: string } | null
  description: string | null
  image: string | null
  thumb: string | null
  tone: string
  soldOut: boolean
  sizes: Size[]
}

const TONES = ['#F3E2C4', '#F4DDDC', '#D9E7EC', '#E4DDD2', '#EFD9CC', '#F6EBCB', '#DDE7DA', '#E8DAE6']
const toneOf = (id: string) => TONES[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length]

const slugify = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-+|-+$/g, '')

const photo = (path: string) => `${env.supabaseUrl()}/storage/v1/object/public/product-images/${path}`

type Row = {
  id: string; name: string; brand: string | null; gender: Product['gender']; description: string | null; image_path: string | null
  category: { id: string; name: string; is_active: boolean } | null
  variants: { id: string; size_label: string; price: number; on_hand: number; low_level: number; track_stock: boolean; is_active: boolean; sort_order: number }[]
}

/** What the till sells (minus anything hidden on /manage), newest first, sold-out last. Read fresh on each view. */
export const getProducts = cache(async (): Promise<Product[]> => {
  const percent = (await getPromo())?.percent ?? 0
  const [rows, hidden] = await Promise.all([
    db().from('products')
      .select('id, name, brand, gender, description, image_path, category:categories(id, name, is_active), variants:product_variants(id, size_label, price, on_hand, low_level, track_stock, is_active, sort_order)')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1000),
    db().from('web_hidden_products').select('product_id'),
  ])
  const hide = new Set((must(hidden) as { product_id: string }[]).map(h => h.product_id))

  return (must(rows) as Row[])
    .filter(r => !hide.has(r.id))
    .map(r => {
      const sizes: Size[] = r.variants
        .filter(v => v.is_active && Number(v.price) > 0)
        .sort((a, b) => a.sort_order - b.sort_order || a.price - b.price)
        .map(v => ({
          id: v.id,
          label: v.size_label,
          price: discounted(Number(v.price), percent),
          was: percent ? Number(v.price) : null,
          soldOut: v.track_stock && v.on_hand <= 0,
          left: v.track_stock && v.on_hand > 0 && v.on_hand <= v.low_level ? v.on_hand : null,
        }))
      return {
        id: r.id,
        href: `/product/${slugify(r.name) || 'perfume'}-${r.id.slice(0, 8)}`,
        name: r.name,
        brand: r.brand,
        gender: r.gender,
        category: r.category?.is_active ? { id: r.category.id, name: r.category.name } : null,
        description: r.description,
        image: r.image_path ? photo(r.image_path) : null,
        thumb: r.image_path ? photo(r.image_path.replace(/\.webp$/, '_t.webp')) : null,
        tone: toneOf(r.id),
        soldOut: sizes.every(s => s.soldOut),
        sizes,
      }
    })
    .filter(p => p.sizes.length > 0)
    .sort((a, b) => Number(a.soldOut) - Number(b.soldOut))
})

export type Group = { key: string; label: string; test: (p: Product) => boolean }

/** Women / Men / Unisex (only those in use), then the POS categories. */
export function groupsOf(products: Product[]): Group[] {
  const cats = new Map<string, string>()
  for (const p of products) if (p.category) cats.set(p.category.id, p.category.name)
  const catByName = new Map([...cats].map(([id, name]) => [name.toLowerCase(), id]))

  const groups: Group[] = []
  for (const [g, label] of [['women', 'Women'], ['men', 'Men'], ['unisex', 'Unisex']] as const) {
    const catId = catByName.get(g)
    const test = (p: Product) => p.gender === g || (!!catId && p.category?.id === catId)
    if (products.some(test)) groups.push({ key: g, label, test })
    if (catId) cats.delete(catId)
  }
  for (const [id, label] of cats) groups.push({ key: id, label, test: p => p.category?.id === id })
  return groups
}

/** What the cart and checkout need to show a line, looked up by size id. */
export type LineInfo = { name: string; size: string; price: number; was: number | null; image: string | null; tone: string; href: string; soldOut: boolean }

export function lineLookup(products: Product[]): Record<string, LineInfo> {
  return Object.fromEntries(products.flatMap(p => p.sizes.map(s =>
    [s.id, { name: p.name, size: s.label, price: s.price, was: s.was, image: p.thumb, tone: p.tone, href: p.href, soldOut: s.soldOut }])))
}
