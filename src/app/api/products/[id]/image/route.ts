import crypto from 'node:crypto'
import { route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { db, must, rpc } from '@/lib/supabase-admin'
import { uuid } from '@/lib/sales'
import { IMAGE_BUCKET, imageUrl, processImage, thumbPath } from '@/lib/images'

// The browser shrinks the photo before sending (a phone picture is several MB), but nothing is
// trusted: the server decodes it, rejects anything that is not a real image, and stores its own clean copy.
// Hosting limits request bodies to about 4.5 MB.
const MAX_BYTES = 4_000_000

async function removeFiles(paths: (string | null | undefined)[]) {
  const list = paths.filter((p): p is string => !!p).flatMap(p => [p, thumbPath(p)])
  if (list.length) await db().storage.from(IMAGE_BUCKET).remove(list) // best effort: an orphan file is harmless
}

// Add or replace the photo of a product.  multipart/form-data with a "file" field.
export const POST = route('products', async ({ req, user, params }) => {
  const id = uuid.parse(params.id)
  if (!(req.headers.get('content-type') ?? '').includes('multipart/form-data')) throw new ApiError(415, 'Send the photo as a file upload.')

  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) throw new ApiError(400, 'Choose a photo first.')
  if (file.size > MAX_BYTES) throw new ApiError(413, 'That photo is too big. Try a smaller one (under 4 MB).', 'TOO_BIG')

  const product = must(await db().from('products').select('id, image_path').eq('id', id).single()) as { id: string; image_path: string | null }
  const { full, thumb } = await processImage(Buffer.from(await file.arrayBuffer()))

  const path = `${id}/${crypto.randomUUID()}.webp`
  const storage = db().storage.from(IMAGE_BUCKET)
  const opts = { contentType: 'image/webp', cacheControl: '31536000', upsert: false }
  const a = await storage.upload(path, full, opts)
  const b = a.error ? a : await storage.upload(thumbPath(path), thumb, opts)
  if (a.error || b.error) {
    await removeFiles([path])
    console.error('[images] upload failed:', (a.error ?? b.error)?.message)
    throw new ApiError(502, 'Could not save the photo. Check that the product-images storage exists (run migration 004).', 'STORAGE')
  }

  must(await db().from('products').update({ image_path: path, updated_at: new Date().toISOString() }).eq('id', id).select('id').single())
  await removeFiles([product.image_path])
  await rpc('audit', { p_actor: user.id, p_action: 'product.image', p_entity: 'product', p_entity_id: id, p_meta: {} })
  return json({ image: imageUrl(path, true) }, 201)
})

export const DELETE = route('products', async ({ user, params }) => {
  const id = uuid.parse(params.id)
  const product = must(await db().from('products').select('id, image_path').eq('id', id).single()) as { id: string; image_path: string | null }
  must(await db().from('products').update({ image_path: null, updated_at: new Date().toISOString() }).eq('id', id).select('id').single())
  await removeFiles([product.image_path])
  await rpc('audit', { p_actor: user.id, p_action: 'product.image_remove', p_entity: 'product', p_entity_id: id, p_meta: {} })
  return json({ ok: true })
})
