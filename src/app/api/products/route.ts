import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { db, must, rpc } from '@/lib/supabase-admin'
import { can } from '@/lib/permissions'
import { uuid } from '@/lib/sales'
import { variantFields } from '@/lib/schemas'
import { imageUrl } from '@/lib/images'
import type { AdminProduct } from '@/lib/types'

const newVariant = z.object({
  ...variantFields,
  cost: z.number().min(0).max(1_000_000).default(0),
  opening_stock: z.number().int().min(0).max(100_000).default(0),
})

const newProduct = z.object({
  name: z.string().trim().min(1, 'Give the product a name.').max(120),
  brand: z.string().trim().max(80).nullish().transform(v => v || null),
  gender: z.enum(['women', 'men', 'unisex']).nullish().transform(v => v ?? null),
  category_id: uuid.nullish().transform(v => v ?? null),
  description: z.string().trim().max(1000).nullish().transform(v => v || null),
  variants: z.array(newVariant).min(1, 'Add at least one size.').max(20),
})

// Everything the Products screen needs. Costs are only sent to people allowed to see profit.
export const GET = route('products', async ({ user }) => {
  const rows = must(await db().from('products')
    .select('id, name, brand, gender, description, category_id, is_active, publish_online, image_path, variants:product_variants(id, size_label, sku, barcode, price, cost, on_hand, low_level, track_stock, is_active, sort_order)')
    .order('name').limit(2000)) as unknown as (Omit<AdminProduct, 'image'> & { image_path: string | null })[]

  const showCost = can(user, 'profit')
  const products = rows.map(({ image_path, ...p }) => ({
    ...p,
    image: imageUrl(image_path, true),
    variants: p.variants
      .sort((a, b) => a.sort_order - b.sort_order || a.price - b.price)
      .map(v => ({ ...v, cost: showCost ? v.cost : null })),
  }))
  return json({ products })
})

export const POST = route('products', async ({ req, user }) => {
  const b = await readJson(req, newProduct)
  const sizes = b.variants.map(v => v.size_label.toLowerCase())
  if (new Set(sizes).size !== sizes.length) throw new ApiError(400, 'Two sizes have the same name.')

  const product = must(await db().from('products')
    .insert({ name: b.name, brand: b.brand, gender: b.gender, category_id: b.category_id, description: b.description })
    .select('id').single()) as { id: string }

  const showCost = can(user, 'profit')
  const { data: created, error } = await db().from('product_variants')
    .insert(b.variants.map((v, i) => ({
      product_id: product.id, size_label: v.size_label, price: v.price, cost: showCost ? v.cost : 0,
      low_level: v.low_level, barcode: v.barcode, sku: v.sku, sort_order: i,
    })))
    .select('id')

  if (error || !created) {
    await db().from('products').delete().eq('id', product.id) // don't leave a product with no sizes
    throw new Error(error?.message ?? 'Could not create the sizes.')
  }

  // Opening stock goes through the ledger like every other change.
  for (const [i, v] of b.variants.entries()) {
    if (v.opening_stock > 0) {
      await rpc('adjust_stock', {
        p_variant: created[i].id, p_staff: user.id, p_kind: 'count',
        p_delta: null, p_counted: v.opening_stock, p_note: 'Opening stock',
      })
    }
  }
  return json({ id: product.id }, 201)
})
