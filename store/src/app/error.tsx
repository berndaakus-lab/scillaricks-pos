'use client'
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="px-5 py-20 text-center">
      <h1 className="h-section">The page did not load</h1>
      <p className="mt-2 text-ink-500">Check your internet connection and try again.</p>
      <button onClick={reset} className="btn-dark mt-4">Try again</button>
    </div>
  )
}
