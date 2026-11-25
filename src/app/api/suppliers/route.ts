import { z } from 'zod'
import { readJson, route } from '@/lib/api'
import { json } from '@/lib/errors'
import { db, must } from '@/lib/supabase-admin'
import type { Supplier } from '@/lib/types'

export const GET = route('inventory', async () =>
  json({ suppliers: must(await db().from('suppliers').select('id, name, phone').eq('is_active', true).order('name')) as Supplier[] }))

export const POST = route('inventory', async ({ req }) => {
  const b = await readJson(req, z.object({
    name: z.string().trim().min(1).max(80),
    phone: z.string().trim().max(20).nullish().transform(v => v || null),
  }))
  return json({ supplier: must(await db().from('suppliers').insert(b).select('id, name, phone').single()) as Supplier }, 201)
})
