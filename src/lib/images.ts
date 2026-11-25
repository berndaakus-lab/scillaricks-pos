import 'server-only'
import sharp from 'sharp'
import { env } from './env'
import { ApiError } from './errors'

export const IMAGE_BUCKET = 'product-images'

/** The small copy stored next to the main photo:  abc.webp → abc_t.webp */
export const thumbPath = (path: string) => path.replace(/\.webp$/, '_t.webp')

/**
 * Public URL of a product photo. The bucket is public for reading, so the browser (and later the
 * website) loads photos straight from Supabase Storage. Only our server can write to it.
 */
export function imageUrl(path: string | null | undefined, thumb = false): string | null {
  if (!path) return null
  return `${env().SUPABASE_URL}/storage/v1/object/public/${IMAGE_BUCKET}/${thumb ? thumbPath(path) : path}`
}

const OK_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'tiff'])

/**
 * Whatever the phone sends, store a clean copy: real image data only (anything else is
 * rejected), rotated upright, GPS/EXIF removed, flattened on white, saved as WebP.
 *   full  ≤ 900 px   — product page / website
 *   thumb ≤ 360 px   — till, lists
 */
export async function processImage(input: Buffer): Promise<{ full: Buffer; thumb: Buffer }> {
  try {
    const meta = await sharp(input, { failOn: 'error', limitInputPixels: 50_000_000 }).metadata()
    if (!meta.format || !OK_FORMATS.has(meta.format)) throw new Error('format')

    const base = () => sharp(input, { failOn: 'error', limitInputPixels: 50_000_000 })
      .rotate().flatten({ background: '#ffffff' })
    const [full, thumb] = await Promise.all([
      base().resize({ width: 900, height: 900, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
      base().resize({ width: 360, height: 360, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer(),
    ])
    return { full, thumb }
  } catch {
    throw new ApiError(400, 'That file is not a photo we can use. Choose a JPG, PNG or WebP picture.', 'BAD_IMAGE')
  }
}
