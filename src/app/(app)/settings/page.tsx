'use client'
import { useState } from 'react'
import { ErrorBox, Field, PageHeader, Spinner, useToast } from '@/components/ui'
import { api, errorText, useApi } from '@/lib/client'
import type { ShopInfo } from '@/lib/types'

export default function SettingsPage() {
  const { data, error, reload } = useApi<{ shop: ShopInfo }>('/api/settings')
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Settings" sub="How your shop appears on receipts, and how the till behaves." />
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {!data && !error && <div className="grid place-items-center py-20 text-ink-400"><Spinner size={26} /></div>}
      {data && <SettingsForm shop={data.shop} />}
    </div>
  )
}

function SettingsForm({ shop }: { shop: ShopInfo }) {
  const toast = useToast()
  const [f, setF] = useState({
    shop_name: shop.shop_name, address: shop.address ?? '', phone: shop.phone ?? '', receipt_footer: shop.receipt_footer,
    allow_negative_stock: shop.allow_negative_stock, idle_lock_minutes: String(shop.idle_lock_minutes),
    credit_days: String(shop.credit_days), credit_limit: shop.credit_limit ? String(shop.credit_limit) : '',
    momo_network: shop.momo_network ?? 'MTN', momo_number: shop.momo_number ?? '', momo_name: shop.momo_name ?? '', momo_merchant_id: shop.momo_merchant_id ?? '',
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(s => ({ ...s, [k]: v }))

  async function save() {
    setBusy(true); setErr(null)
    try {
      await api('/api/settings', { method: 'PATCH', body: {
        shop_name: f.shop_name, address: f.address || null, phone: f.phone || null, receipt_footer: f.receipt_footer,
        allow_negative_stock: f.allow_negative_stock, idle_lock_minutes: Number(f.idle_lock_minutes),
        credit_days: Number(f.credit_days), credit_limit: Number(f.credit_limit || 0),
        momo_network: f.momo_network, momo_number: f.momo_number || null, momo_name: f.momo_name || null, momo_merchant_id: f.momo_merchant_id || null,
      } })
      toast('Settings saved.', 'ok')
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-6">
      <section className="card space-y-4 p-5">
        <h2 className="font-display text-[24px] font-semibold">Receipt</h2>
        <Field label="Shop name"><input className="input" value={f.shop_name} onChange={e => set('shop_name', e.target.value)} /></Field>
        <Field label="Address"><input className="input" value={f.address} onChange={e => set('address', e.target.value)} placeholder="Shown under the name" /></Field>
        <Field label="Phone"><input className="input" inputMode="tel" value={f.phone} onChange={e => set('phone', e.target.value)} /></Field>
        <Field label="Message at the bottom"><input className="input" value={f.receipt_footer} onChange={e => set('receipt_footer', e.target.value)} /></Field>
      </section>

      <section className="card space-y-5 p-5">
        <h2 className="font-display text-[24px] font-semibold">Till</h2>
        <Field label="Lock the till after (minutes without touching it)" hint="Anyone using the tablet must enter their PIN again after this.">
          <input className="input w-28" inputMode="numeric" value={f.idle_lock_minutes} onChange={e => set('idle_lock_minutes', e.target.value.replace(/\D/g, ''))} />
        </Field>
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" checked={f.allow_negative_stock} onChange={e => set('allow_negative_stock', e.target.checked)} className="mt-1 h-5 w-5 accent-[#C49A3A]" />
          <span><span className="block text-[15px] font-semibold">Allow selling when the system shows no stock</span>
            <span className="block text-[13px] text-ink-400">Off is safer: the till refuses a sale that would take stock below zero. Turn on only while you are still entering your stock.</span></span>
        </label>
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="font-display text-[24px] font-semibold">Mobile Money</h2>
          <p className="mt-1 text-[13px] text-ink-400">The till shows this when a customer pays with MoMo. Check it carefully: money sent to a wrong number is hard to get back.</p>
        </div>
        <Field label="Network">
          <select className="input" value={f.momo_network} onChange={e => set('momo_network', e.target.value as typeof f.momo_network)}>
            <option value="MTN">MTN</option><option value="Telecel">Telecel</option><option value="AT">AT</option>
          </select>
        </Field>
        <Field label="MoMo number"><input className="input" inputMode="tel" value={f.momo_number} onChange={e => set('momo_number', e.target.value)} placeholder="024 123 4567" /></Field>
        <Field label="Registered name" hint="The name the customer sees before they confirm."><input className="input" value={f.momo_name} onChange={e => set('momo_name', e.target.value)} /></Field>
        <Field label="Merchant ID (optional)"><input className="input" value={f.momo_merchant_id} onChange={e => set('momo_merchant_id', e.target.value)} /></Field>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="font-display text-[24px] font-semibold">Credit (pay later)</h2>
        <Field label="Days to pay" hint="The pay-by date suggested on a credit sale.">
          <input className="input w-28" inputMode="numeric" value={f.credit_days} onChange={e => set('credit_days', e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label="Most one person can owe (GH₵)" hint="Leave empty for no limit.">
          <input className="input w-40" inputMode="decimal" value={f.credit_limit} onChange={e => set('credit_limit', e.target.value.replace(/[^0-9.]/g, ''))} placeholder="No limit" />
        </Field>
      </section>

      {err && <p role="alert" className="text-[14px] font-medium text-bad">{err}</p>}
      <button onClick={save} disabled={busy || !f.shop_name.trim() || !f.idle_lock_minutes || !(Number(f.credit_days) >= 1)} className="btn-primary w-full">{busy ? <Spinner /> : 'Save settings'}</button>
    </div>
  )
}
