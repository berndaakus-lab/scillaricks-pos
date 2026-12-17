/** A photo in an arched niche, like a bottle on a perfumer's display wall. */
export function Niche({ src, alt, tone, dim, eager, className = '' }: {
  src: string | null; alt: string; tone: string; dim?: boolean; eager?: boolean; className?: string
}) {
  return (
    <span className={`block overflow-hidden rounded-b-[10px] rounded-t-[999px] ${className}`} style={{ background: src ? '#fff' : tone }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async"
          className={`h-full w-full object-contain object-bottom p-3 ${dim ? 'opacity-40 grayscale' : ''}`} />
      ) : (
        <span aria-hidden="true" className={`grid h-full place-items-center font-display text-[clamp(28px,6vw,64px)] font-semibold text-gold-700 ${dim ? 'opacity-40' : ''}`}>
          {alt.trim().charAt(0).toUpperCase()}
        </span>
      )}
    </span>
  )
}
