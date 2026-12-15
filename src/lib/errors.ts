import 'server-only'
import { NextResponse } from 'next/server'
import { ZodError } from 'zod'

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message)
  }
}

export function json(data: unknown, status = 200, headers?: Record<string, string>) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

// Error codes raised by the SQL functions (supabase/migrations/002_functions.sql).
const DB_MESSAGES: Record<string, [number, string]> = {
  EMPTY_CART:          [400, 'The cart is empty.'],
  INVALID_QTY:         [400, 'Check the quantities, they must be whole numbers above zero.'],
  INVALID_DISCOUNT:    [400, 'The discount cannot be more than the sale.'],
  INVALID_TOTAL:       [400, 'The total must be more than zero.'],
  INVALID_STATUS:      [400, 'That payment method does not match the sale.'],
  INVALID_KIND:        [400, 'Unknown stock change type.'],
  CASH_SHORT:          [400, 'The cash received is less than the total.'],
  ITEM_UNAVAILABLE:    [409, 'One of the items is no longer on sale. Refresh the catalogue.'],
  CANNOT_VOID:         [409, 'This sale cannot be voided (already voided, or not paid).'],
  WEAK_PIN:            [400, 'That PIN is too easy to guess. Owners and managers need 6–8 digits, cashiers 4–8. Avoid 0000 or 1234.'],
  USERNAME_TAKEN:      [409, 'That username is already in use.'],
  STAFF_NOT_FOUND:     [404, 'Staff member not found.'],
  SHIFT_ALREADY_OPEN:  [409, 'You already have a cash drawer open.'],
  NO_OPEN_SHIFT:       [409, 'There is no open cash drawer to close.'],
  NOTHING_TO_RECEIVE:  [400, 'Add at least one item to receive.'],
  CREDIT_NEEDS_CUSTOMER: [400, 'A credit sale needs the customer\'s name and phone number.'],
  INVALID_DUE_DATE:    [400, 'Choose a pay-by date from today up to one year ahead.'],
  DEPOSIT_TOO_BIG:     [400, 'The amount paid now must be less than the total. If they are paying it all, use Cash.'],
  DEBT_HAS_PAYMENTS:   [409, 'The customer has already paid part of this debt, so the sale cannot be voided. Undo the cash payments first.'],
  CANNOT_REVERSE:      [409, 'That payment can no longer be undone.'],
  MOMO_REFERENCE:      [400, 'Enter the transaction ID from the MoMo message (6 to 40 letters and numbers).'],
  REFERENCE_USED:      [409, 'That transaction ID was already used. Check the MoMo message again.'],
  CANNOT_WRITE_OFF:    [409, 'This debt is already closed.'],
  INVALID_SALE_DATE:   [400, 'Choose a day before today, up to 14 days back.'],
  CANNOT_BACKDATE:     [409, 'This sale cannot be moved to another day.'],
}

// Unique-index names → friendly text.
const UNIQUE_MESSAGES: [string, string][] = [
  ['variants_barcode_key', 'That barcode is already used by another size.'],
  ['variants_sku_key', 'That SKU is already used by another size.'],
  ['variants_product_size', 'This product already has a size with that name.'],
  ['categories_name_key', 'A category with that name already exists.'],
  ['suppliers_name_key', 'A supplier with that name already exists.'],
  ['products_slug_key', 'Another product already uses that web address.'],
  ['customers_phone_key', 'A customer with that phone already exists.'],
]

export function errorResponse(err: unknown) {
  if (err instanceof ApiError) return json({ message: err.message, code: err.code }, err.status)

  if (err instanceof ZodError) {
    const first = err.issues[0]
    const where = first?.path.length ? `${first.path.join('.')}: ` : ''
    return json({ message: `${where}${first?.message ?? 'Invalid request.'}`, code: 'INVALID_INPUT' }, 400)
  }

  const msg = err instanceof Error ? err.message : String(err)

  // OUT_OF_STOCK:<product size>:<how many left>
  const oos = msg.match(/OUT_OF_STOCK:(.+):(-?\d+)$/)
  if (oos) {
    const left = Number(oos[2])
    return json({
      message: left > 0 ? `Only ${left} of ${oos[1]} in stock.` : `${oos[1]} is out of stock.`,
      code: 'OUT_OF_STOCK',
    }, 409)
  }

  // CREDIT_LIMIT:<owes now>:<limit>   and   OVERPAY:<owes now>
  const limit = msg.match(/CREDIT_LIMIT:([\d.]+):([\d.]+)/)
  if (limit) {
    return json({ message: `Over the credit limit. They already owe GH₵${limit[1]} and the limit is GH₵${limit[2]}.`, code: 'CREDIT_LIMIT' }, 409)
  }
  const over = msg.match(/OVERPAY:([\d.]+)/)
  if (over) return json({ message: `Enter an amount from 1 pesewa up to GH₵${over[1]}, which is what they owe.`, code: 'OVERPAY' }, 400)

  const key = Object.keys(DB_MESSAGES).find(k => msg.includes(k))
  if (key) {
    const [status, message] = DB_MESSAGES[key]
    return json({ message, code: key }, status)
  }

  if (msg.includes('duplicate key')) {
    const hit = UNIQUE_MESSAGES.find(([name]) => msg.includes(name))
    return json({ message: hit?.[1] ?? 'That already exists.', code: 'DUPLICATE' }, 409)
  }

  // Setup problems the owner can fix themselves. These messages name only environment variables
  // and migration files, never values or SQL.
  if (msg.startsWith('Missing or invalid environment variables')) {
    console.error('[pos] config:', msg)
    return json({ message: `The server is not set up yet. ${msg}`, code: 'NOT_CONFIGURED' }, 500)
  }
  if (/fetch failed|Invalid API key|JWT|Invalid.*key|ENOTFOUND|ECONNREFUSED/i.test(msg)) {
    console.error('[pos] database connection:', msg)
    return json({ message: 'Cannot reach the database. Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the hosting settings.', code: 'DB_CONNECTION' }, 500)
  }
  if (/Could not find the function|schema cache|does not exist/i.test(msg)) {
    console.error('[pos] database not migrated:', msg)
    return json({ message: 'The database is missing tables or functions. Run every file in supabase/migrations in order (001 to 007).', code: 'DB_NOT_MIGRATED' }, 500)
  }

  // Never leak internals (table names, SQL) to the browser. Details stay in the server log.
  console.error('[pos] unexpected error:', msg)
  return json({ message: 'Something went wrong on our side. Please try again.', code: 'SERVER_ERROR' }, 500)
}
