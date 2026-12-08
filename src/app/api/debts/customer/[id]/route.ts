import { route } from '@/lib/api'
import { ApiError, json } from '@/lib/errors'
import { db, must, rpc } from '@/lib/supabase-admin'
import { uuid } from '@/lib/sales'
import type { DebtLine, RepaymentLine } from '@/lib/types'

// One person's account: what they took, what they paid.
export const GET = route('sell', async ({ params }) => {
  const id = uuid.parse(params.id)
  const { data: customer } = await db().from('customers').select('id, name, phone').eq('id', id).maybeSingle()
  if (!customer) throw new ApiError(404, 'Customer not found.')

  const [debts, repayments, owes] = await Promise.all([
    db().from('debts')
      .select('id, amount, paid_amount, due_date, status, note, created_at, sale:sales(id, receipt_no, items:sale_items(product_name, size_label, qty))')
      .eq('customer_id', id).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(100),
    db().from('debt_repayments')
      .select('id, amount, method, status, created_at, reverse_reason, received_by:staff!received_by(name)')
      .eq('customer_id', id).in('status', ['success', 'reversed']).order('created_at', { ascending: false }).limit(100),
    rpc<number>('customer_owes', { p_customer: id }),
  ])

  return json({
    customer,
    owes: Number(owes),
    debts: must(debts) as unknown as DebtLine[],
    repayments: must(repayments) as unknown as RepaymentLine[],
  })
})
