'use client'

/**
 * Shrink a phone photo (often 3–8 MB) to about 200 KB before sending it: longest side 1200 px,
 * upright, on white. The server re-checks and re-encodes it anyway; this only saves data and time.
 */
export async function downscale(file: File, max = 1200, quality = 0.86): Promise<File> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('That picture could not be opened. Try a JPG or PNG photo.')
  }
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This device cannot prepare the photo.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', quality))
  if (!blob) throw new Error('This device cannot prepare the photo.')
  return new File([blob], 'photo.jpg', { type: 'image/jpeg' })
}

/** Upload a product's photo. Returns the URL of the saved (small) copy. */
export async function uploadProductImage(productId: string, file: File): Promise<string> {
  const small = await downscale(file)
  const body = new FormData()
  body.append('file', small)
  let res: Response
  try {
    res = await fetch(`/api/products/${productId}/image`, { method: 'POST', body, credentials: 'same-origin' })
  } catch {
    throw new Error('No connection. Check the internet and try again.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.message ?? 'Could not save the photo.')
  return data.image as string
}
