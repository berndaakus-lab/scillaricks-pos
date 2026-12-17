'use client'
import { useRef, useState, useTransition } from 'react'
import { savePromo, type Saved } from '../app/manage/actions'

/** Phone photos are several megabytes: scale down on the phone before sending. */
async function shrink(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / picture.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(picture.width * scale)
  canvas.height = Math.round(picture.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff' // see-through parts of a PNG would otherwise turn black
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('no picture'))), 'image/jpeg', 0.85))
}

type Current = { is_on: boolean; message: string | null; percent: number; starts_on: string | null; ends_on: string | null; image: string | null }

export function PromoForm({ promo }: { promo: Current }) {
  const [busy, start] = useTransition()
  const [result, setResult] = useState<Saved>({ error: null, saved: false })
  const [percent, setPercent] = useState(String(promo.percent))
  const photo = useRef<HTMLInputElement>(null)
  const off = Math.min(90, Math.max(0, Math.round(Number(percent) || 0)))

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const file = photo.current?.files?.[0]
    start(async () => {
      setResult({ error: null, saved: false })
      if (file) {
        try { data.set('image', await shrink(file), 'banner.jpg') } catch { setResult({ error: 'That picture could not be opened. Try a JPG or PNG.', saved: false }); return }
      }
      const out = await savePromo(data)
      setResult(out)
      if (out.saved && photo.current) photo.current.value = ''
    })
  }

  return (
    <form onSubmit={submit} className="panel flex flex-col gap-4">
      <label className="flex min-h-[44px] items-center gap-3 text-lg font-bold">
        <input type="checkbox" name="is_on" defaultChecked={promo.is_on} className="h-6 w-6" /> Promo switched on
      </label>
      <label className="font-semibold">Banner message
        <input className="field" name="message" maxLength={120} defaultValue={promo.message ?? ''} placeholder="Christmas sale: 20% off everything" />
      </label>
      <label className="font-semibold">Percentage off every perfume
        <input className="field" name="percent" type="number" inputMode="numeric" min={0} max={90} step={1} required value={percent} onChange={e => setPercent(e.target.value)} />
        <span className="mt-1 block text-[13px] font-normal text-ink-500">
          {off ? `A GH₵200 perfume sells online for GH₵${200 - off * 2}.` : '0 shows the banner without lowering any price.'}
        </span>
      </label>
      <div className="flex flex-wrap gap-3">
        <label className="flex-1 font-semibold">First day (optional)<input className="field" type="date" name="starts_on" defaultValue={promo.starts_on ?? ''} /></label>
        <label className="flex-1 font-semibold">Last day (optional)<input className="field" type="date" name="ends_on" defaultValue={promo.ends_on ?? ''} /></label>
      </div>
      <div>
        <label className="font-semibold">Banner picture (optional)
          <input ref={photo} type="file" accept="image/*" className="mt-1 block w-full text-[14px] font-normal" />
        </label>
        <p className="mt-1 text-[13px] text-ink-500">A wide picture looks best, about three times as wide as it is tall.</p>
        {promo.image && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={promo.image} alt="Current banner" className="mt-3 w-full rounded-xl border border-line" />
            <label className="mt-2 flex min-h-[44px] items-center gap-2"><input type="checkbox" name="remove" className="h-5 w-5" /> Remove this picture</label>
          </>
        )}
      </div>
      {result.error && <p role="alert" className="font-semibold text-bad">{result.error}</p>}
      {result.saved && <p role="status" className="font-semibold text-ok">Saved.</p>}
      <button className="btn-dark" disabled={busy}>{busy ? 'Saving…' : 'Save promo'}</button>
    </form>
  )
}
