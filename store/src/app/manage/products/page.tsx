import type { Metadata } from 'next'
import { SubmitButton } from '../../../components/manage'
import { StaffNav } from '../../../components/staff-nav'
import { db, must } from '../../../lib/db'
import { requireStaff } from '../../../lib/staff'
import { setHidden } from '../actions'

export const metadata: Metadata = { title: 'Online products', robots: { index: false } }

export default async function Products() {
  const staff = await requireStaff()
  const [rows, hidden] = await Promise.all([
    db().from('products').select('id, name, brand, image_path').eq('is_active', true).order('name').limit(1000),
    db().from('web_hidden_products').select('product_id'),
  ])
  const hide = new Set((must(hidden) as { product_id: string }[]).map(h => h.product_id))
  const products = must(rows) as { id: string; name: string; brand: string | null; image_path: string | null }[]

  return (
    <>
      <StaffNav on="/manage/products" name={staff.name} />
      <main className="mx-auto max-w-4xl px-4 pb-16 pt-6">
        <h1 className="h-section">Products online</h1>
        <p className="mb-4 mt-1 text-ink-500">Everything on the till shows in the shop unless you hide it. Add photos, prices and stock on the till.</p>
        <ul className="panel divide-y divide-line !py-1">
          {products.map(p => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span>
                <strong>{p.name}</strong>{p.brand && <span className="text-ink-500">, {p.brand}</span>}
                <span className="block text-[13px]">
                  {hide.has(p.id) ? <b className="text-bad">Hidden from the shop</b> : <span className="text-ok">In the shop</span>}
                  {!p.image_path && <span className="text-warn">, no photo yet</span>}
                </span>
              </span>
              <form action={setHidden}>
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="hide" value={hide.has(p.id) ? '0' : '1'} />
                <SubmitButton className="btn-outline">{hide.has(p.id) ? 'Show' : 'Hide'}</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      </main>
    </>
  )
}
