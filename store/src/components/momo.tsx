import { ghs } from '../lib/format'
import type { Momo } from '../lib/shop'

/** Where to send the money: exactly what is saved under Settings on the till. */
export function MomoDetails({ momo, amount, reference }: { momo: Momo; amount: number; reference?: string }) {
  const number = momo.number?.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3')
  return (
    <div className="panel !border-gold text-center">
      <p className="text-[14px]">When your order arrives, send <strong>{ghs(amount)}</strong> by {momo.network} Mobile Money to</p>
      <p className="mt-1 text-[28px] font-bold">{number ?? `Merchant ID ${momo.merchantId}`}</p>
      {momo.name && <p className="font-semibold">{momo.name}</p>}
      {number && momo.merchantId && <p className="text-[14px] text-ink-500">Merchant ID {momo.merchantId}</p>}
      {reference && <p className="mt-2 text-[14px]">Use <strong>{reference}</strong> as the reference.</p>}
    </div>
  )
}
