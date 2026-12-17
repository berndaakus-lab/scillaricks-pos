import type { Metadata } from 'next'
import { PromoForm } from '../../../components/promo-form'
import { StaffNav } from '../../../components/staff-nav'
import { db } from '../../../lib/db'
import { bannerUrl, getPromo } from '../../../lib/promo'
import { requireStaff } from '../../../lib/staff'

export const metadata: Metadata = { title: 'Promo', robots: { index: false } }

export default async function PromoPage() {
  const staff = await requireStaff()
  const [{ data, error }, showing] = await Promise.all([
    db().from('web_promo').select('is_on, message, percent, starts_on, ends_on, image_path').maybeSingle(),
    getPromo(),
  ])
  const today = new Date().toISOString().slice(0, 10)
  const status = showing ? 'Showing in the shop now.'
    : !data?.is_on ? 'Off.'
      : data.starts_on && today < data.starts_on ? `On, starts ${data.starts_on}.`
        : data.ends_on && today > data.ends_on ? `Ended ${data.ends_on}.`
          : 'On, but there is nothing to show yet: add a message, a picture or a percentage.'

  return (
    <>
      <StaffNav on="/manage/promo" name={staff.name} />
      <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
        <h1 className="h-section">Promo</h1>
        {error ? (
          <p className="mt-3 font-semibold text-bad">To set up promos, run store/supabase/web_store.sql in Supabase again.</p>
        ) : (
          <>
            <p className="mb-4 mt-1 text-ink-500">{status} Prices on the till do not change.</p>
            <PromoForm promo={{
              is_on: !!data?.is_on, message: data?.message ?? null, percent: data?.percent ?? 0,
              starts_on: data?.starts_on ?? null, ends_on: data?.ends_on ?? null,
              image: data?.image_path ? bannerUrl(data.image_path) : null,
            }} />
          </>
        )}
      </main>
    </>
  )
}
