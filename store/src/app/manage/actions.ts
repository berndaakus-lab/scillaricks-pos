'use server'
import crypto from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { db, must, rpc } from '../../lib/db'
import { visitorIp } from '../../lib/ip'
import { canManage, clearStaffSession, createStaffSession, requireStaff } from '../../lib/staff'

const uuid = z.string().uuid()

type Row = { staff_id: string | null; role: string | null; session_version: number | null; status: string }

export async function signIn(_prev: { error: string | null }, data: FormData): Promise<{ error: string | null }> {
  const username = String(data.get('username') ?? '').trim()
  const pin = String(data.get('pin') ?? '')
  if (username.length < 3 || username.length > 30 || !/^\d{4,8}$/.test(pin)) return { error: 'Enter your till username and PIN.' }

  const row = (await rpc<Row[]>('verify_pin', { p_username: username, p_pin: pin, p_ip: await visitorIp() }))?.[0]
  if (row?.status === 'throttled') return { error: 'Too many attempts from this device. Wait 10 minutes.' }
  if (row?.status === 'locked') return { error: 'Too many wrong PINs. This login is locked for 10 minutes.' }
  if (row?.status !== 'ok' || !row.staff_id) return { error: 'Wrong username or PIN.' }
  if (!canManage(row.role)) return { error: 'Only an owner or manager can open this page.' }

  await createStaffSession(row.staff_id, row.session_version ?? 1)
  redirect('/manage')
}

export async function signOut() {
  await clearStaffSession()
  redirect('/manage/login')
}

export async function advanceOrder(data: FormData) {
  const staff = await requireStaff()
  const id = uuid.parse(data.get('id'))
  const status = z.enum(['ready', 'completed', 'cod_out']).parse(data.get('status'))
  try {
    await rpc('web_advance_order', { p_order: id, p_status: status, p_actor: staff.id })
  } catch (err) {
    // Someone else already moved it on: the refreshed list shows where it is.
    if (!String(err).includes('BAD_STATUS')) throw err
  }
  revalidatePath('/manage')
}

export async function cancelOrder(data: FormData) {
  const staff = await requireStaff()
  const id = uuid.parse(data.get('id'))
  try {
    await rpc('web_cancel_order', { p_order: id, p_actor: staff.id })
  } catch (err) {
    if (!String(err).includes('BAD_STATUS')) throw err
  }
  revalidatePath('/manage')
}

/** Money received for a pay-on-delivery order: this is what puts the sale on the till. */
export async function recordPayment(_prev: { error: string | null }, data: FormData): Promise<{ error: string | null }> {
  const staff = await requireStaff()
  const id = uuid.parse(data.get('id'))
  const method = z.enum(['momo', 'cash']).parse(data.get('method'))
  try {
    await rpc('web_cod_paid', { p_order: id, p_method: method, p_reference: String(data.get('reference') ?? '').slice(0, 60), p_actor: staff.id })
  } catch (err) {
    const m = String(err)
    if (m.includes('MOMO_REFERENCE')) return { error: 'Enter the transaction ID from the MoMo message (6 to 40 letters and numbers).' }
    if (m.includes('REFERENCE_USED')) return { error: 'That transaction ID was already used. Check the MoMo message again.' }
    if (!m.includes('BAD_STATUS')) throw err // already recorded or cancelled: the refreshed list shows it
  }
  revalidatePath('/manage')
  return { error: null }
}

/** The shop's on/off switch. Off = customers see "Opening soon"; orders already placed carry on. */
export async function setShopOpen(data: FormData) {
  const staff = await requireStaff()
  const open = data.get('open') === '1'
  must(await db().from('web_settings').upsert({ id: true, is_open: open }).select('id').single())
  await rpc('audit', { p_actor: staff.id, p_action: open ? 'web_shop.open' : 'web_shop.close', p_entity: 'web_shop', p_entity_id: 'shop', p_meta: {} })
  revalidatePath('/manage')
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).transform(v => v || null)
const promo = z.object({
  message: z.string().trim().max(120).transform(v => v || null),
  percent: z.coerce.number().int().min(0).max(90),
  starts_on: day,
  ends_on: day,
})

export type Saved = { error: string | null; saved: boolean }
const fail = (error: string): Saved => ({ error, saved: false })

export async function savePromo(data: FormData): Promise<Saved> {
  const staff = await requireStaff()
  const parsed = promo.safeParse(Object.fromEntries(['message', 'percent', 'starts_on', 'ends_on'].map(k => [k, data.get(k) ?? ''])))
  if (!parsed.success) return fail('The percentage must be a whole number from 0 to 90, and the message 120 letters at most.')
  const p = parsed.data
  if (p.starts_on && p.ends_on && p.ends_on < p.starts_on) return fail('The last day is before the first day.')

  const current = await db().from('web_promo').select('image_path').maybeSingle()
  if (current.error) return fail('Run store/supabase/web_store.sql in Supabase again first.')
  const oldPath: string | null = current.data?.image_path ?? null
  let imagePath = data.get('remove') === 'on' ? null : oldPath

  const file = data.get('image')
  if (file instanceof File && file.size > 0) {
    if (file.size > 2 * 1024 * 1024) return fail('That picture is too large.')
    const bytes = Buffer.from(await file.arrayBuffer())
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return fail('That picture could not be read. Try a JPG or PNG.')
    imagePath = `promo/${crypto.randomUUID()}.jpg`
    const up = await db().storage.from('web-banners').upload(imagePath, bytes, { contentType: 'image/jpeg' })
    if (up.error) return fail('The picture did not upload. Try again.')
  }

  const row = { id: true, is_on: data.get('is_on') === 'on', ...p, image_path: imagePath, updated_at: new Date().toISOString() }
  must(await db().from('web_promo').upsert(row).select('id').single())
  if (oldPath && oldPath !== imagePath) await db().storage.from('web-banners').remove([oldPath]) // a leftover file does no harm
  await rpc('audit', { p_actor: staff.id, p_action: 'web_promo.save', p_entity: 'web_promo', p_entity_id: 'promo', p_meta: { on: row.is_on, percent: p.percent, starts_on: p.starts_on, ends_on: p.ends_on } })
  revalidatePath('/manage/promo')
  return { error: null, saved: true }
}

const zone = z.object({ name: z.string().trim().min(1).max(80), fee: z.coerce.number().min(0).max(10000) })

export async function addZone(data: FormData) {
  await requireStaff()
  const z_ = zone.safeParse({ name: data.get('name'), fee: data.get('fee') })
  if (z_.success) must(await db().from('web_zones').insert(z_.data).select('id').single())
  revalidatePath('/manage/delivery')
}

export async function saveZone(data: FormData) {
  await requireStaff()
  const id = uuid.parse(data.get('id'))
  const z_ = zone.safeParse({ name: data.get('name'), fee: data.get('fee') })
  if (z_.success) must(await db().from('web_zones').update({ ...z_.data, is_active: data.get('is_active') === 'on' }).eq('id', id).select('id').single())
  revalidatePath('/manage/delivery')
}

export async function setHidden(data: FormData) {
  await requireStaff()
  const id = uuid.parse(data.get('id'))
  if (data.get('hide') === '1') must(await db().from('web_hidden_products').upsert({ product_id: id }).select('product_id'))
  else must(await db().from('web_hidden_products').delete().eq('product_id', id).select('product_id'))
  revalidatePath('/manage/products')
}
