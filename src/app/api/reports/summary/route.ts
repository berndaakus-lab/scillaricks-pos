import { ApiError, json } from '@/lib/errors'
import { route } from '@/lib/api'
import { rpc } from '@/lib/supabase-admin'
import { can } from '@/lib/permissions'
import type { Report } from '@/lib/types'

const DATE = /^\d{4}-\d{2}-\d{2}$/

export const GET = route('reports', async ({ req, user }) => {
  const url = new URL(req.url)
  const today = new Date().toISOString().slice(0, 10)
  const from = url.searchParams.get('from') ?? today
  const to = url.searchParams.get('to') ?? today
  if (!DATE.test(from) || !DATE.test(to) || from > to) throw new ApiError(400, 'Pick a valid date range.')
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000
  if (days > 366) throw new ApiError(400, 'Pick a range of one year or less.')

  const r = await rpc<Report>('report_summary', { p_from: from, p_to: to })
  if (can(user, 'profit')) {
    r.profit = Number(r.gross) - Number(r.cogs ?? 0)
  } else {
    delete r.cogs
    delete r.stock.value_at_cost
  }
  return json(r)
})
