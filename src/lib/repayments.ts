import 'server-only'
import { db } from './supabase-admin'
import { ApiError } from './errors'
import { can } from './permissions'
import type { SessionUser } from './session'

export type Repayment = {
  id: string
  amount: number
  status: 'pending' | 'success' | 'failed' | 'reversed'
  reference: string | null
  created_at: string
  received_by: string | null
}

/** A repayment this person may follow: their own, or anyone's if they manage credit. */
export async function loadRepaymentFor(user: SessionUser, id: string): Promise<Repayment> {
  const { data } = await db().from('debt_repayments')
    .select('id, amount, status, reference, created_at, received_by').eq('id', id).maybeSingle()
  const row = data as Repayment | null
  if (!row || (!can(user, 'credit') && row.received_by !== user.id)) throw new ApiError(404, 'Payment not found.')
  return row
}
