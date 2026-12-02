'use client'
import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, Plus, Search, Trash2 } from 'lucide-react'
import { useSession } from '@/components/session-context'
import { Badge, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, useToast } from '@/components/ui'
import { PhotoPicker, Thumb } from '@/components/product-image'
import { api, errorText, useApi } from '@/lib/client'
import { uploadProductImage } from '@/lib/image-client'
import { ghs } from '@/lib/money'
import type { AdminProduct, AdminVariant, Category } from '@/lib/types'

const PRESETS = ['10ml', '30ml', '50ml', '100ml', 'Decant 5ml', 'Gift set']
const GENDERS = [['', 'Not set'], ['women', 'Women'], ['men', 'Men'], ['unisex', 'Unisex']] as const

export default function ProductsPage() {
  const { data, error, loading, reload } = useApi<{ products: AdminProduct[] }>('/api/products')
  const cats = useApi<{ categories: Category[] }>('/api/categories')
  const [q, setQ] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<AdminProduct | 'new' | null>(null)

  const catName = (id: string | null) => cats.data?.categories.find(c => c.id === id)?.name
  const list = useMemo(() => {
    const tokens = q.toLowerCase().split(/\s+/).filter(Boolean)
    return (data?.products ?? [])
      .filter(p => showArchived ? !p.is_active : p.is_active)
      .filter(p => tokens.every(t => `${p.name} ${p.brand ?? ''} ${catName(p.category_id) ?? ''}`.toLowerCase().includes(t)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, q, showArchived, cats.data])

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Products" sub="Perfumes and their sizes. Archive instead of deleting, so old sales stay readable."
        actions={<button onClick={() => setEditing('new')} className="btn-gold"><Plus size={19} /> Add product</button>} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search products" aria-label="Search products" className="input pl-11" />
        </div>
        <button className="chip" data-on={showArchived} onClick={() => setShowArchived(s => !s)}>Archived</button>
      </div>

      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      <div className="card overflow-hidden">
        {loading && !data ? <div className="grid place-items-center py-16 text-ink-400"><Spinner size={26} /></div>
          : list.length === 0 ? <Empty title={showArchived ? 'No archived products' : 'No products yet'}>{showArchived ? '' : 'Add your first perfume to start selling.'}</Empty>
          : (
            <ul className="divide-y divide-line">
              {list.map(p => (
                <li key={p.id}>
                  <button onClick={() => setEditing(p)} className="flex w-full items-center gap-4 px-4 py-3.5 text-left hover:bg-paper">
                    <Thumb src={p.image} name={p.name} size={56} />
                    <div className="min-w-0 flex-1">
                      {p.brand && <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold-700">{p.brand}</p>}
                      <p className="truncate font-display text-[22px] font-semibold leading-tight">{p.name}</p>
                      <p className="truncate text-[13px] text-ink-400">{[catName(p.category_id), p.gender && p.gender !== catName(p.category_id)?.toLowerCase() ? p.gender : null].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="hidden flex-wrap justify-end gap-1.5 sm:flex">
                      {p.variants.filter(v => v.is_active).map(v => (
                        <Badge key={v.id} tone={v.track_stock && v.on_hand <= 0 ? 'bad' : v.track_stock && v.on_hand <= v.low_level ? 'warn' : 'neutral'}>{v.size_label} · {ghs(v.price).replace('.00', '')}</Badge>
                      ))}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>

      <ProductEditor
        product={editing} categories={cats.data?.categories ?? []} reloadCategories={cats.reload}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} onChanged={reload}
      />
    </div>
  )
}

// ───────────────────────── create / edit ─────────────────────────

type NewSize = { size_label: string; price: string; cost: string; opening_stock: string; low_level: string; barcode: string }
const blankSize = (label = ''): NewSize => ({ size_label: label, price: '', cost: '', opening_stock: '', low_level: '3', barcode: '' })

function ProductEditor({ product, categories, reloadCategories, onClose, onSaved, onChanged }: {
  product: AdminProduct | 'new' | null; categories: Category[]; reloadCategories: () => void
  onClose: () => void; onSaved: () => void; onChanged: () => void
}) {
  const { can } = useSession()
  const toast = useToast()
  const isNew = product === 'new'
  const p = product && product !== 'new' ? product : null

  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [gender, setGender] = useState('')
  const [description, setDescription] = useState('')
  const [sizes, setSizes] = useState<NewSize[]>([blankSize('100ml')])
  const [newCat, setNewCat] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [adding, setAdding] = useState<NewSize | null>(null)
  const [photo, setPhoto] = useState<File | null>(null)      // chosen for a new product, uploaded after it is created
  const [preview, setPreview] = useState<string | null>(null)
  const [imgUrl, setImgUrl] = useState<string | null>(null)   // saved photo of the product being edited
  const [imgBusy, setImgBusy] = useState(false)

  // reset the form whenever a different product is opened
  const key = isNew ? 'new' : p?.id ?? ''
  const [lastKey, setLastKey] = useState('')
  if (key !== lastKey) {
    setLastKey(key); setErr(null); setNewCat(''); setAdding(null); setPhoto(null); setPreview(null); setImgUrl(p?.image ?? null)
    setName(p?.name ?? ''); setBrand(p?.brand ?? ''); setCategoryId(p?.category_id ?? ''); setGender(p?.gender ?? '')
    setDescription(p?.description ?? ''); setSizes([blankSize('100ml')])
  }

  async function addCategory() {
    if (!newCat.trim()) return
    try {
      const r = await api<{ category: Category }>('/api/categories', { body: { name: newCat.trim() } })
      reloadCategories(); setCategoryId(r.category.id); setNewCat('')
    } catch (e) { setErr(errorText(e)) }
  }

  const num = (s: string) => (s === '' ? 0 : Number(s))
  const sizeBody = (s: NewSize) => ({
    size_label: s.size_label, price: num(s.price), cost: num(s.cost), opening_stock: Math.trunc(num(s.opening_stock)),
    low_level: Math.trunc(num(s.low_level)), barcode: s.barcode || null,
  })

  async function save() {
    setBusy(true); setErr(null)
    try {
      const details = { name, brand: brand || null, gender: gender || null, category_id: categoryId || null, description: description || null }
      if (isNew) {
        const created = await api<{ id: string }>('/api/products', { body: { ...details, variants: sizes.map(sizeBody) } })
        if (photo) {
          try { await uploadProductImage(created.id, photo); toast('Product added with its photo.', 'ok') }
          catch (e) { toast(`Product added, but the photo was not saved: ${errorText(e)} Open the product to add it again.`, 'bad') }
        } else toast('Product added.', 'ok')
      } else if (p) {
        await api(`/api/products/${p.id}`, { method: 'PATCH', body: details })
        toast('Saved.', 'ok')
      }
      onSaved()
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  async function pickPhoto(file: File) {
    setErr(null)
    if (isNew) { setPhoto(file); setPreview(URL.createObjectURL(file)); return }
    if (!p) return
    setImgBusy(true)
    try { setImgUrl(await uploadProductImage(p.id, file)); toast('Photo saved.', 'ok'); onChanged() }
    catch (e) { setErr(errorText(e)) } finally { setImgBusy(false) }
  }

  async function removePhoto() {
    if (isNew) { setPhoto(null); setPreview(null); return }
    if (!p) return
    setImgBusy(true)
    try { await api(`/api/products/${p.id}/image`, { method: 'DELETE' }); setImgUrl(null); toast('Photo removed.', 'ok'); onChanged() }
    catch (e) { setErr(errorText(e)) } finally { setImgBusy(false) }
  }

  async function setActive(active: boolean) {
    if (!p) return
    setBusy(true)
    try { await api(`/api/products/${p.id}`, { method: 'PATCH', body: { is_active: active } }); toast(active ? 'Restored.' : 'Archived. It no longer shows on the till.', 'ok'); onSaved() }
    catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  async function addSize() {
    if (!p || !adding) return
    setBusy(true); setErr(null)
    try { await api(`/api/products/${p.id}`, { body: sizeBody(adding) }); setAdding(null); toast('Size added.', 'ok'); onChanged() }
    catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  const sizesOk = sizes.every(s => s.size_label.trim() && s.price !== '')
  const canSave = name.trim() && (!isNew || sizesOk)

  return (
    <Modal open={!!product} onClose={onClose} title={isNew ? 'New product' : p?.name} wide
      footer={
        <div className="flex gap-2">
          {p && <button onClick={() => setActive(!p.is_active)} disabled={busy} className="btn-quiet">{p.is_active ? <><Archive size={18} /> Archive</> : <><ArchiveRestore size={18} /> Restore</>}</button>}
          <button onClick={save} disabled={busy || !canSave} className="btn-primary flex-1">{busy ? <Spinner /> : isNew ? 'Add product' : 'Save details'}</button>
        </div>
      }>
      <div className="mb-5"><PhotoPicker src={isNew ? preview : imgUrl} name={name} busy={imgBusy} onPick={pickPhoto} onRemove={removePhoto} /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Perfume name"><input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Sauvage Eau de Parfum" autoFocus={isNew} /></Field>
        <Field label="Brand"><input className="input" value={brand} onChange={e => setBrand(e.target.value)} placeholder="e.g. Dior" /></Field>
        <Field label="Category">
          <select className="input" value={categoryId} onChange={e => setCategoryId(e.target.value)}>
            <option value="">No category</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="For">
          <select className="input" value={gender} onChange={e => setGender(e.target.value)}>
            {GENDERS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </Field>
      </div>
      <div className="mt-2 flex gap-2">
        <input className="input h-10 text-[14px]" value={newCat} onChange={e => setNewCat(e.target.value)} placeholder="New category" aria-label="New category" />
        <button onClick={addCategory} disabled={!newCat.trim()} className="btn-quiet btn-sm shrink-0">Add category</button>
      </div>
      <div className="mt-4"><Field label="Notes (optional)"><textarea className="input h-20 py-3" value={description} onChange={e => setDescription(e.target.value)} placeholder="Fragrance notes, anything to remember" /></Field></div>

      {/* sizes */}
      <h3 className="mb-2 mt-7 font-display text-[22px] font-semibold">Sizes</h3>
      {isNew ? (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {PRESETS.map(pr => (
              <button key={pr} onClick={() => setSizes(s => s.some(x => x.size_label === pr) ? s : [...s.filter(x => x.size_label || x.price), blankSize(pr)])} className="chip h-9 text-[13px]">+ {pr}</button>
            ))}
          </div>
          <div className="space-y-2.5">
            {sizes.map((s, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1.2fr_1fr_1fr_1fr_auto]">
                <input className="input h-11" placeholder="Size" aria-label="Size" value={s.size_label} onChange={e => setSizes(l => l.map((x, j) => j === i ? { ...x, size_label: e.target.value } : x))} />
                <input className="input h-11" placeholder="Price GH₵" aria-label="Price" inputMode="decimal" value={s.price} onChange={e => setSizes(l => l.map((x, j) => j === i ? { ...x, price: e.target.value.replace(/[^0-9.]/g, '') } : x))} />
                <input className="input h-11" placeholder="In stock now" aria-label="Opening stock" inputMode="numeric" value={s.opening_stock} onChange={e => setSizes(l => l.map((x, j) => j === i ? { ...x, opening_stock: e.target.value.replace(/\D/g, '') } : x))} />
                {can('profit')
                  ? <input className="input h-11" placeholder="Cost GH₵" aria-label="Cost" inputMode="decimal" value={s.cost} onChange={e => setSizes(l => l.map((x, j) => j === i ? { ...x, cost: e.target.value.replace(/[^0-9.]/g, '') } : x))} />
                  : <input className="input h-11" placeholder="Low at" aria-label="Warn when stock is" inputMode="numeric" value={s.low_level} onChange={e => setSizes(l => l.map((x, j) => j === i ? { ...x, low_level: e.target.value.replace(/\D/g, '') } : x))} />}
                <button onClick={() => setSizes(l => l.length > 1 ? l.filter((_, j) => j !== i) : l)} aria-label="Remove size" disabled={sizes.length < 2}
                  className="col-span-2 flex h-10 items-center justify-end gap-1.5 text-[13px] font-medium text-ink-400 hover:text-bad disabled:opacity-30 sm:col-span-1 sm:h-11 sm:w-11 sm:justify-center"><Trash2 size={17} /><span className="sm:hidden">Remove this size</span></button>
              </div>
            ))}
          </div>
          <button onClick={() => setSizes(l => [...l, blankSize()])} className="btn-quiet btn-sm mt-3"><Plus size={16} /> Another size</button>
          <p className="mt-3 text-[12.5px] text-ink-400">&quot;In stock now&quot; is the opening count. You can change the low-stock warning level and barcode later.</p>
        </>
      ) : p && (
        <>
          <div className="space-y-2.5">{p.variants.map(v => <VariantRow key={v.id} v={v} showCost={can('profit')} onSaved={onChanged} />)}</div>
          {adding ? (
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-gold/50 bg-gold-50 p-3 sm:grid-cols-4">
              <input className="input h-11" placeholder="Size" value={adding.size_label} onChange={e => setAdding({ ...adding, size_label: e.target.value })} autoFocus />
              <input className="input h-11" placeholder="Price GH₵" inputMode="decimal" value={adding.price} onChange={e => setAdding({ ...adding, price: e.target.value.replace(/[^0-9.]/g, '') })} />
              <input className="input h-11" placeholder="In stock now" inputMode="numeric" value={adding.opening_stock} onChange={e => setAdding({ ...adding, opening_stock: e.target.value.replace(/\D/g, '') })} />
              <div className="flex gap-2"><button onClick={addSize} disabled={busy || !adding.size_label.trim() || adding.price === ''} className="btn-primary btn-sm flex-1">Add</button>
                <button onClick={() => setAdding(null)} className="btn-quiet btn-sm">Cancel</button></div>
            </div>
          ) : <button onClick={() => setAdding(blankSize())} className="btn-quiet btn-sm mt-3"><Plus size={16} /> Add a size</button>}
        </>
      )}
      {err && <p role="alert" className="mt-4 text-[14px] font-medium text-bad">{err}</p>}
    </Modal>
  )
}

function VariantRow({ v, showCost, onSaved }: { v: AdminVariant; showCost: boolean; onSaved: () => void }) {
  const toast = useToast()
  const [size, setSize] = useState(v.size_label)
  const [price, setPrice] = useState(String(v.price))
  const [cost, setCost] = useState(v.cost != null ? String(v.cost) : '')
  const [low, setLow] = useState(String(v.low_level))
  const [barcode, setBarcode] = useState(v.barcode ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const dirty = size !== v.size_label || Number(price) !== v.price || Number(low) !== v.low_level || (barcode || null) !== v.barcode
    || (showCost && Number(cost) !== (v.cost ?? 0))

  async function save(extra: Partial<{ is_active: boolean }> = {}) {
    setBusy(true); setErr(null)
    try {
      await api(`/api/variants/${v.id}`, { method: 'PATCH', body: {
        size_label: size, price: Number(price), low_level: Math.trunc(Number(low)), barcode: barcode || null,
        ...(showCost ? { cost: Number(cost) } : {}), ...extra,
      } })
      toast('Saved.', 'ok'); onSaved()
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <div className={`rounded-xl border p-3 ${v.is_active ? 'border-line' : 'border-dashed border-line-strong bg-paper-2 opacity-75'}`}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Field label="Size"><input className="input h-11" value={size} onChange={e => setSize(e.target.value)} /></Field>
        <Field label="Price GH₵"><input className="input h-11" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
        {showCost && <Field label="Cost GH₵"><input className="input h-11" inputMode="decimal" value={cost} onChange={e => setCost(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>}
        <Field label="Warn at"><input className="input h-11" inputMode="numeric" value={low} onChange={e => setLow(e.target.value.replace(/\D/g, ''))} /></Field>
        <Field label="Barcode"><input className="input h-11" value={barcode} onChange={e => setBarcode(e.target.value)} placeholder="Scan or type" /></Field>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="text-[13px] text-ink-400">{v.track_stock ? `${v.on_hand} in stock (change it in Stock)` : 'Stock not tracked'}</span>
        <div className="flex gap-2">
          <button onClick={() => save({ is_active: !v.is_active })} disabled={busy} className="btn-quiet btn-sm">{v.is_active ? 'Archive size' : 'Restore'}</button>
          {dirty && <button onClick={() => save()} disabled={busy || !size.trim() || price === ''} className="btn-primary btn-sm">{busy ? <Spinner size={15} /> : 'Save'}</button>}
        </div>
      </div>
      {err && <p role="alert" className="mt-2 text-[13.5px] font-medium text-bad">{err}</p>}
    </div>
  )
}
