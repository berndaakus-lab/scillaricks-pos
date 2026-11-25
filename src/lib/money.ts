// Ghana cedis. Amounts travel as numbers with at most 2 decimals.
const fmt = new Intl.NumberFormat('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtWhole = new Intl.NumberFormat('en-GH', { maximumFractionDigits: 0 })

export const ghs = (n: number | string | null | undefined) => `GH₵${fmt.format(Number(n) || 0)}`

/** No decimals when the amount is whole: GH₵350 instead of GH₵350.00 (tiles, chips). */
export const ghsShort = (n: number | string | null | undefined) => {
  const v = Number(n) || 0
  return Number.isInteger(v) ? `GH₵${fmtWhole.format(v)}` : ghs(v)
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const toPesewas = (n: number | string) => Math.round(Number(n) * 100)
