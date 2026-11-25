'use client'
import { useRef } from 'react'
import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { Spinner } from './ui'

/** A product photo, or a quiet placeholder (the first letter, in the display serif) when there is none. */
export function Thumb({ src, name, size = 64, className = '' }: { src?: string | null; name: string; size?: number; className?: string }) {
  const box = { width: size, height: size }
  const radius = size >= 80 ? 'rounded-xl' : 'rounded-lg'
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" style={box}
      className={`shrink-0 ${radius} border border-line bg-white object-contain ${className}`} />
  ) : (
    <span aria-hidden style={box}
      className={`grid shrink-0 place-items-center ${radius} bg-paper-2 font-display font-semibold text-gold-700 ${className}`}>
      <span style={{ fontSize: size * 0.42 }} className="leading-none">{(name.trim()[0] ?? '·').toUpperCase()}</span>
    </span>
  )
}

/**
 * Photo field for the product form. `src` is the current photo (saved URL or a local preview).
 * The parent decides what happens with the chosen file (upload now, or after the product is created).
 */
export function PhotoPicker({ src, name, busy, onPick, onRemove }: {
  src: string | null; name: string; busy?: boolean; onPick: (file: File) => void; onRemove?: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="flex items-center gap-4">
      <div className="relative">
        <Thumb src={src} name={name || 'P'} size={96} />
        {busy && <span className="absolute inset-0 grid place-items-center rounded-xl bg-ivory/80"><Spinner size={22} /></span>}
      </div>
      <div className="flex flex-col items-start gap-2">
        <input ref={input} type="file" accept="image/*" hidden
          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f) }} />
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="btn-quiet btn-sm">
          {src ? <ImagePlus size={16} /> : <Camera size={16} />} {src ? 'Change photo' : 'Add photo'}
        </button>
        {src && onRemove && (
          <button type="button" onClick={onRemove} disabled={busy} className="flex items-center gap-1.5 text-[13px] font-medium text-ink-400 hover:text-bad">
            <Trash2 size={14} /> Remove photo
          </button>
        )}
        <p className="text-[12px] text-ink-400">Take a photo or pick one. It is shrunk automatically.</p>
      </div>
    </div>
  )
}
