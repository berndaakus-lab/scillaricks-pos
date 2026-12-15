'use client'
import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { fmtDate, fmtDateTime } from '@/lib/client'
import { ghs } from '@/lib/money'
import { intlPhone, maskPhone } from '@/lib/phone'
import type { Receipt } from '@/lib/types'

/** Width of the thermal paper in this device's printer. A per-device choice, like auto-print. */
export type PaperWidth = 58 | 80
const PAPER_KEY = 'sc_paper_width'

/** 80 mm unless this device was set to 58 mm (also when storage is unavailable). */
export function getPaperWidth(): PaperWidth {
  try { return localStorage.getItem(PAPER_KEY) === '58' ? 58 : 80 } catch { return 80 }
}

export function savePaperWidth(w: PaperWidth) {
  try { localStorage.setItem(PAPER_KEY, String(w)) } catch { /* not fatal: falls back to 80 mm */ }
}

const rule = <div className="my-1.5 border-t border-dashed border-black" />
const Row = ({ l, r, bold }: { l: string; r: string; bold?: boolean }) => (
  <div className={`flex justify-between gap-2 ${bold ? 'font-bold' : ''}`}><span className="min-w-0 break-words">{l}</span><span className="whitespace-nowrap">{r}</span></div>
)

/** The thermal slip, 58 mm or 80 mm. Printed monochrome, so the name is set in type rather than the gold logo. */
export function ReceiptSlip({ receipt: r, copy, paper = 80 }: { receipt: Receipt; copy?: boolean; paper?: PaperWidth }) {
  const paid = r.payments.filter(p => p.status === 'success')
  const when = r.paid_at ?? r.created_at
  return (
    <div className={`slip slip-${paper}`}>
      <div className="text-center">
        <div className="slip-title font-bold uppercase">{r.shop.shop_name}</div>
        {r.shop.address && <div>{r.shop.address}</div>}
        {r.shop.phone && <div>Tel {r.shop.phone}</div>}
      </div>
      {rule}
      <Row l="Receipt" r={r.receipt_no ?? '—'} bold />
      <Row l="Date" r={fmtDateTime(when)} />
      {r.entered_at && <div>Entered late on {fmtDateTime(r.entered_at)}</div>}
      {r.cashier && <Row l="Served by" r={r.cashier.name} />}
      {r.customer && <Row l="Customer" r={[r.customer.name, maskPhone(r.customer.phone)].filter(Boolean).join(' ')} />}
      {rule}
      {r.items.map(i => (
        <div key={i.id} className="mb-1">
          <div>{i.brand ? `${i.brand} ` : ''}{i.product_name} {i.size_label}</div>
          <Row l={`  ${i.qty} x ${ghs(i.unit_price)}`} r={ghs(i.line_total)} />
        </div>
      ))}
      {rule}
      {r.discount > 0 && <><Row l="Subtotal" r={ghs(r.subtotal)} /><Row l="Discount" r={`-${ghs(r.discount)}`} /></>}
      <div className="slip-total"><Row l="TOTAL" r={ghs(r.total)} bold /></div>
      {paid.map(p => (
        <div key={p.id}>
          {p.method === 'cash' ? (
            <>
              <Row l="Cash" r={ghs(p.tendered ?? p.amount)} />
              {(p.change_given ?? 0) > 0 && <Row l="Change" r={ghs(p.change_given)} />}
            </>
          ) : (
            <>
              <Row l="Mobile Money" r={ghs(p.amount)} />
              {p.reference && <div className="break-all">Ref: {p.reference.split('~')[0]}</div>}
            </>
          )}
        </div>
      ))}
      {r.debt && r.debt.status !== 'cancelled' && (
        <div className="mt-1.5 border border-black px-1.5 py-1">
          <Row l="BALANCE OWED" r={ghs(r.debt.amount - r.debt.paid_amount)} bold />
          <Row l="Pay by" r={fmtDate(r.debt.due_date)} />
          <div className="mt-3 flex items-end gap-1"><span>Signature:</span><span className="flex-1 border-b border-black" /></div>
        </div>
      )}
      {rule}
      <div className="text-center">{r.shop.receipt_footer}</div>
      {r.status === 'voided' && <div className="mt-2 border border-black py-1 text-center text-[14px] font-bold">*** VOIDED ***</div>}
      {copy && <div className="mt-2 text-center">— Customer copy (reprint) —</div>}
    </div>
  )
}

/**
 * Prints a receipt with window.print(). The slip is portalled to <body> so the print
 * stylesheet (globals.css) can hide everything else.
 * The paper width (58 or 80 mm) is this device's setting; the matching @page size is injected
 * with each job, because an @page rule cannot be switched by a class.
 * On the device, set the thermal printer as the default and choose the same paper size in the print dialog.
 */
export function usePrintReceipt() {
  const [job, setJob] = useState<{ receipt: Receipt; copy: boolean; paper: PaperWidth; at: number } | null>(null)

  const print = useCallback((receipt: Receipt, copy = false) => setJob({ receipt, copy, paper: getPaperWidth(), at: Date.now() }), [])

  useEffect(() => {
    if (!job) return
    // wait for React to paint the slip, then open the print dialog
    const id = requestAnimationFrame(() => requestAnimationFrame(() => window.print()))
    return () => cancelAnimationFrame(id)
  }, [job])

  const slip = job && typeof document !== 'undefined'
    ? createPortal(
        <div id="print-root">
          <style>{`@page { size: ${job.paper}mm auto; margin: 0; }`}</style>
          <ReceiptSlip receipt={job.receipt} copy={job.copy} paper={job.paper} />
        </div>,
        document.body)
    : null
  return { print, slip }
}

/** Plain-text receipt for WhatsApp / SMS. */
export function receiptText(r: Receipt): string {
  const lines = [
    `*${r.shop.shop_name}*`,
    `Receipt ${r.receipt_no ?? ''}`,
    fmtDateTime(r.paid_at ?? r.created_at),
    '',
    ...r.items.map(i => `${i.qty} × ${i.brand ? `${i.brand} ` : ''}${i.product_name} ${i.size_label} — ${ghs(i.line_total)}`),
    '',
    ...(r.discount > 0 ? [`Discount: -${ghs(r.discount)}`] : []),
    `*Total: ${ghs(r.total)}*`,
    ...(r.debt && r.debt.status !== 'cancelled'
      ? [`Paid now: ${ghs(r.total - r.debt.amount)}`, `*Balance owed: ${ghs(r.debt.amount - r.debt.paid_amount)}* (pay by ${fmtDate(r.debt.due_date)})`]
      : [r.payments.some(p => p.method === 'momo' && p.status === 'success') ? 'Paid by Mobile Money' : 'Paid in cash']),
    '',
    r.shop.receipt_footer,
  ]
  return lines.join('\n')
}

export const whatsappLink = (phone: string, r: Receipt) =>
  `https://wa.me/${intlPhone(phone)}?text=${encodeURIComponent(receiptText(r))}`
