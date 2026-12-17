import Link from 'next/link'
export default function NotFound() {
  return (
    <div className="px-5 py-20 text-center">
      <h1 className="h-section">We could not find that page</h1>
      <Link href="/shop" className="btn-dark mt-4">Shop all perfumes</Link>
    </div>
  )
}
