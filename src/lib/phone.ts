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

export type Network = 'mtn' | 'vod' | 'tgo'

export function detectNetwork(phone: string): Network {
  const p = phone.slice(0, 3)
  if (['024', '054', '055', '059', '025'].includes(p)) return 'mtn'
  if (['020', '050'].includes(p)) return 'vod'
  if (['027', '057', '026', '056', '023', '028'].includes(p)) return 'tgo'
  return 'mtn'
}

export const NETWORK_LABEL: Record<Network, string> = { mtn: 'MTN MoMo', vod: 'Telecel Cash', tgo: 'AT Money' }
