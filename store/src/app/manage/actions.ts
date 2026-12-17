'use server'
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
  const status = z.enum(['ready', 'completed']).parse(data.get('status'))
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
