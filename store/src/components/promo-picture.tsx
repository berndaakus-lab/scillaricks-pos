import Link from 'next/link'
import { getPromo } from '../lib/promo'

/** The banner picture uploaded on /manage, when a promo is showing. */
export async function PromoPicture({ boxed }: { boxed?: boolean }) {
  const promo = await getPromo()
  if (!promo?.image) return null
  return (
    <Link href="/shop" className={`block ${boxed ? 'mb-6' : 'bg-ink-950'}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={promo.image} alt={promo.message} className={`mx-auto block h-auto w-full max-w-6xl ${boxed ? 'rounded-2xl' : ''}`} />
    </Link>
  )
}
