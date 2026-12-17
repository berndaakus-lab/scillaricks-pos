import type { Metadata } from 'next'
import { SubmitButton } from '../../../components/manage'
import { StaffNav } from '../../../components/staff-nav'
import { getZones } from '../../../lib/shop'
import { requireStaff } from '../../../lib/staff'
import { addZone, saveZone } from '../actions'

export const metadata: Metadata = { title: 'Delivery areas', robots: { index: false } }

export default async function Delivery() {
  const staff = await requireStaff()
  const zones = await getZones(false)
  return (
    <>
      <StaffNav on="/manage/delivery" name={staff.name} />
      <main className="mx-auto max-w-4xl px-4 pb-16 pt-6">
        <h1 className="h-section">Delivery areas</h1>
        <p className="mb-4 mt-1 text-ink-500">Customers choose one of these at checkout and pay its fee. With none switched on, the shop offers pick up only.</p>
        <ul className="flex flex-col gap-3">
          {zones.map(z => (
            <li key={z.id} className="panel">
              <form action={saveZone} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="id" value={z.id} />
                <label className="flex-[2_1_200px] font-semibold">Area<input className="field" name="name" defaultValue={z.name} required maxLength={80} /></label>
                <label className="flex-[1_1_100px] font-semibold">Fee, GH₵<input className="field" name="fee" type="number" min="0" step="0.5" defaultValue={z.fee} required /></label>
                <label className="flex min-h-[50px] items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={z.is_active} className="h-5 w-5" /> Offered</label>
                <SubmitButton className="btn-outline">Save</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
        <form action={addZone} className="panel mt-5 flex flex-wrap items-end gap-3">
          <label className="flex-[2_1_200px] font-semibold">New area<input className="field" name="name" required maxLength={80} placeholder="Area name" /></label>
          <label className="flex-[1_1_100px] font-semibold">Fee, GH₵<input className="field" name="fee" type="number" min="0" step="0.5" required /></label>
          <SubmitButton className="btn-dark">Add area</SubmitButton>
        </form>
      </main>
    </>
  )
}
