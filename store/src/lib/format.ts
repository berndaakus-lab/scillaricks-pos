export function ghs(n: number | string): string {
  const v = Number(n) || 0
  return 'GH₵' + v.toLocaleString('en-GH', Number.isInteger(v) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** Ghana numbers as 0XXXXXXXXX. Accepts spaces, +233 and 233. */
export function normalizePhone(input: unknown): string | null {
  let d = String(input ?? '').replace(/\D/g, '')
  if (d.startsWith('233') && d.length === 12) d = `0${d.slice(3)}`
  if (d.length === 9 && !d.startsWith('0')) d = `0${d}`
  return /^0\d{9}$/.test(d) ? d : null
}

export const whatsapp = (phone: string, text: string) => `https://wa.me/233${phone.slice(1)}?text=${encodeURIComponent(text)}`
