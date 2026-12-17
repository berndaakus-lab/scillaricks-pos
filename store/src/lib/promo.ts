import 'server-only'
import { cache } from 'react'
import { db } from './db'
import { env } from './env'

export type Promo = { message: string; percent: number; image: string | null }

export const bannerUrl = (path: string) => `${env.supabaseUrl()}/storage/v1/object/public/web-banners/${path}`

/** The promo showing today, or null. Ghana is on GMT, so the UTC date is the shop's date. */
export const getPromo = cache(async (): Promise<Promo | null> => {
  const { data } = await db().from('web_promo').select('is_on, message, percent, starts_on, ends_on, image_path').maybeSingle()
  if (!data?.is_on) return null
  const today = new Date().toISOString().slice(0, 10)
  if ((data.starts_on && today < data.starts_on) || (data.ends_on && today > data.ends_on)) return null

  const percent = Number(data.percent) || 0
  const message: string = data.message ?? (percent ? `${percent}% off everything online` : '')
  const image: string | null = data.image_path ? bannerUrl(data.image_path) : null
  return message || image ? { message: message || 'See our offer', percent, image } : null
})

/** The same sum, to the pesewa, as web_place_order in the database. */
export const discounted = (price: number, percent: number) => Math.round((Math.round(price * 100) * (100 - percent)) / 100) / 100
