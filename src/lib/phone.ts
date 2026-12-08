// Ghana phone numbers, stored as 0XXXXXXXXX.
// Accepts "024 123 4567", "+233241234567", "233241234567".
export function normalizePhone(input: unknown): string | null {
  let d = String(input ?? '').replace(/\D/g, '')
  if (d.startsWith('233') && d.length === 12) d = `0${d.slice(3)}`
  if (d.length === 9 && !d.startsWith('0')) d = `0${d}`
  return /^0\d{9}$/.test(d) ? d : null
}

/** 0241234567 → 024****567 (printed slips never show a full number). */
export const maskPhone = (p?: string | null) => (p ? `${p.slice(0, 3)}****${p.slice(-3)}` : '')

/** 0241234567 → 233241234567 (for wa.me links). */
export const intlPhone = (p: string) => `233${p.slice(1)}`
