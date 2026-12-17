export default function Loading() {
  return (
    <div role="status" className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-ink-500">
      <span aria-hidden="true" className="h-9 w-9 animate-spin rounded-full border-4 border-line border-t-gold" />
      Loading…
    </div>
  )
}
