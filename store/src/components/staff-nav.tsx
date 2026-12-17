import Link from 'next/link'
import { signOut } from '../app/manage/actions'

const PAGES = [['/manage', 'Orders'], ['/manage/delivery', 'Delivery areas'], ['/manage/products', 'Products'], ['/manage/promo', 'Promo']] as const

export function StaffNav({ on, name }: { on: (typeof PAGES)[number][0]; name: string }) {
  return (
    <header className="bg-ink-950 text-ivory">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <nav aria-label="Staff" className="flex flex-wrap gap-1">
          {PAGES.map(([href, label]) => (
            <Link key={href} href={href} aria-current={on === href ? 'page' : undefined}
              className={`flex min-h-[44px] items-center rounded-full px-4 font-semibold ${on === href ? 'bg-gold text-ink-950' : 'text-ivory'}`}>{label}</Link>
          ))}
        </nav>
        <form action={signOut}>
          <button className="min-h-[44px] rounded-full px-3 text-gold-200 underline">Sign out {name}</button>
        </form>
      </div>
    </header>
  )
}
