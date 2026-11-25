import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, must } from '@/lib/supabase-admin'
import type { Category } from '@/lib/types'

export const GET = route('products', async () =>
  json({ categories: must(await db().from('categories').select('id, name').eq('is_active', true).order('sort_order').order('name')) as Category[] }))

export const POST = route('products', async ({ req }) => {
  const { name } = await readJson(req, z.object({ name: z.string().trim().min(1).max(40) }))
  const row = must(await db().from('categories').insert({ name, sort_order: 50 }).select('id, name').single())
  return json({ category: row as Category }, 201)
})
