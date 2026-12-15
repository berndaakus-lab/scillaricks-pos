// Shapes shared by the API routes and the screens. Numbers are cedis / counts.
import type { Role } from './permissions'

export type User = { id: string; name: string; username: string; role: Role }

export type ShopInfo = {
  shop_name: string
  address: string | null
  phone: string | null
  receipt_footer: string
  allow_negative_stock: boolean
  idle_lock_minutes: number
  credit_limit: number   // 0 = no limit
  credit_days: number
  momo_network: 'MTN' | 'Telecel' | 'AT' | null
  momo_number: string | null
  momo_name: string | null
  momo_merchant_id: string | null
}

export type Category = { id: string; name: string }

export type CatalogVariant = {
  id: string
  size_label: string
  price: number
  on_hand: number
  low_level: number
  track_stock: boolean
  barcode: string | null
  sku: string | null
}

export type CatalogProduct = {
  id: string
  name: string
  brand: string | null
  gender: 'women' | 'men' | 'unisex' | null
  category_id: string | null
  image: string | null   // 360 px photo URL
  variants: CatalogVariant[]
}

export type SaleStatus = 'pending_payment' | 'paid' | 'voided' | 'cancelled'

export type SaleItem = {
  id: string
  product_name: string
  brand: string | null
  size_label: string
  qty: number
  unit_price: number
  line_total: number
}

export type Payment = {
  id: string
  method: 'cash' | 'momo'
  amount: number
  tendered: number | null
  change_given: number | null
  status: 'pending' | 'success' | 'failed'
  reference: string | null
  momo_phone: string | null
  created_at: string
}

export type SaleDetail = {
  id: string
  receipt_no: string | null
  status: SaleStatus
  subtotal: number
  discount: number
  total: number
  note: string | null
  created_at: string
  paid_at: string | null
  voided_at: string | null
  void_reason: string | null
  items: SaleItem[]
  payments: Payment[]
  customer: { name: string | null; phone: string } | null
  cashier: { name: string } | null
  /** Set only for a sale entered late: when it was really keyed in. `paid_at` is the day it happened. */
  entered_at?: string | null
}

/** A sale plus the shop's details: everything needed to print or send a receipt. */
export type Receipt = SaleDetail & { shop: ShopInfo; debt: SaleDebt | null }

export type SaleDebt = { amount: number; paid_amount: number; due_date: string; status: DebtStatus }
export type DebtStatus = 'open' | 'settled' | 'written_off' | 'cancelled'

export type SaleRow = {
  id: string
  receipt_no: string | null
  status: SaleStatus
  total: number
  created_at: string
  paid_at: string | null
  cashier: { name: string } | null
  customer: { name: string | null; phone: string } | null
  payments: { method: 'cash' | 'momo'; status: string }[]
  items: { qty: number }[]
  on_credit?: boolean
}

export type InventoryRow = {
  id: string
  size_label: string
  sku: string | null
  barcode: string | null
  price: number
  cost: number | null
  on_hand: number
  low_level: number
  track_stock: boolean
  product: { id: string; name: string; brand: string | null; category_id: string | null; image: string | null }
}

export type Movement = {
  id: string
  qty: number
  kind: string
  balance_after: number | null
  note: string | null
  at: string
  staff: { name: string } | null
}

export type AdminVariant = {
  id: string
  size_label: string
  sku: string | null
  barcode: string | null
  price: number
  cost: number | null
  on_hand: number
  low_level: number
  track_stock: boolean
  is_active: boolean
  sort_order: number
}

export type AdminProduct = {
  id: string
  name: string
  brand: string | null
  gender: 'women' | 'men' | 'unisex' | null
  description: string | null
  category_id: string | null
  is_active: boolean
  publish_online: boolean
  image: string | null
  variants: AdminVariant[]
}

export type Supplier = { id: string; name: string; phone: string | null }

export type StaffRow = {
  id: string
  name: string
  username: string
  role: Role
  is_active: boolean
  locked_until: string | null
  last_login_at: string | null
}

export type ShiftState = {
  shift: { id: string; opened_at: string; opening_float: number } | null
  cash_sales: number
  expected_cash: number
  last_closed: { closed_at: string; counted_cash: number; expected_cash: number; variance: number } | null
}

export type Report = {
  from: string
  to: string
  sales_count: number
  gross: number
  discounts: number
  units: number
  cogs?: number
  profit?: number
  voids: { count: number; total: number }
  credit?: { given: number; collected: number; owed_now: number; overdue_now: number }
  by_method: { method: 'cash' | 'momo'; amount: number; count: number }[]
  by_day: { date: string; total: number; count: number }[]
  top_items: { name: string; size: string; qty: number; amount: number }[]
  by_cashier: { name: string; count: number; total: number }[]
  stock: { low: number; out: number; units: number; value_at_cost?: number }
}

export type LowStockRow = {
  variant_id: string
  product_name: string
  brand: string | null
  size_label: string
  on_hand: number
  low_level: number
  is_out: boolean
}

export type DebtorRow = { customer_id: string; name: string | null; phone: string; owes: number; oldest_due: string; open_debts: number }

export type DebtLine = {
  id: string
  amount: number
  paid_amount: number
  due_date: string
  status: DebtStatus
  note: string | null
  created_at: string
  sale: { id: string; receipt_no: string | null; items: { product_name: string; size_label: string; qty: number }[] } | null
}

export type RepaymentLine = {
  id: string
  amount: number
  method: 'cash' | 'momo'
  status: 'pending' | 'success' | 'failed' | 'reversed'
  created_at: string
  reverse_reason: string | null
  received_by: { name: string } | null
}

export type DebtorDetail = {
  customer: { id: string; name: string | null; phone: string }
  owes: number
  debts: DebtLine[]
  repayments: RepaymentLine[]
}
