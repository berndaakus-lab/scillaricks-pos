/* Shown by the service worker when a page cannot be reached. */
export const metadata = { title: 'Offline' }

export default function Offline() {
  return (
    <main className="grid min-h-dvh place-items-center bg-ink-950 px-6 text-center text-ivory">
      <div className="max-w-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/mark.png" alt="" width={120} height={120} className="mx-auto mb-6 h-28 w-28" />
        <h1 className="font-display text-[34px] font-semibold text-gold-300">No connection</h1>
        <p className="mt-3 text-[15px] text-ink-300">
          The till needs the internet to record sales and take Mobile Money. Check the Wi-Fi or data, then try again.
        </p>
        <a href="/sell" className="btn-gold mt-8">Try again</a>
      </div>
    </main>
  )
}
