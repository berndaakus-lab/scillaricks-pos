'use client'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BarChart3, Banknote, Ellipsis, HandCoins, Boxes, ClipboardList, Lock, Settings, ShoppingBag, Sparkles, Users, KeyRound, type LucideIcon } from 'lucide-react'
import { SessionCtx } from './session-context'
import { InstallButton } from './install-app'
import { Field, Modal, Spinner, useToast } from './ui'
import { api, errorText } from '@/lib/client'
import { can, ROLE_LABEL, type Perm } from '@/lib/permissions'
import type { ShopInfo, User } from '@/lib/types'

type Item = { href: string; label: string; icon: LucideIcon; perm: Perm }

const NAV: Item[] = [
  { href: '/sell', label: 'Sell', icon: ShoppingBag, perm: 'sell' },
  { href: '/sales', label: 'Sales', icon: ClipboardList, perm: 'sell' },
  { href: '/inventory', label: 'Stock', icon: Boxes, perm: 'inventory' },
  { href: '/debts', label: 'Debtors', icon: HandCoins, perm: 'sell' },
  { href: '/dashboard', label: 'Reports', icon: BarChart3, perm: 'reports' },
  { href: '/products', label: 'Products', icon: Sparkles, perm: 'products' },
  { href: '/drawer', label: 'Drawer', icon: Banknote, perm: 'sell' },
  { href: '/staff', label: 'Staff', icon: Users, perm: 'staff' },
  { href: '/settings', label: 'Settings', icon: Settings, perm: 'settings' },
]

export function AppShell({ user, shop, children }: { user: User; shop: ShopInfo; children: ReactNode }) {
  const path = usePathname()
  const items = NAV.filter(i => can(user, i.perm))
  const [menu, setMenu] = useState(false)
  const [more, setMore] = useState(false)
  // Phones: 5 tabs fit and the last one is always the account. With more than 4 pages, show the first 3
  // and put the rest under "More".
  const tabs = items.length <= 4 ? items : items.slice(0, 3)
  const overflow = items.length <= 4 ? [] : items.slice(3)
  const [lowCount, setLowCount] = useState(0)

  // Auto-lock: after a few quiet minutes the till signs out, so a tablet left on the counter is safe.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const lock = async () => {
      await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {})
      window.location.href = '/login?locked=1'
    }
    const reset = () => { clearTimeout(timer); timer = setTimeout(lock, shop.idle_lock_minutes * 60_000) }
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const
    events.forEach(e => window.addEventListener(e, reset, { passive: true }))
    reset()
    return () => { clearTimeout(timer); events.forEach(e => window.removeEventListener(e, reset)) }
  }, [shop.idle_lock_minutes])

  // Low-stock badge on the Stock tab, refreshed every two minutes (as the owner works).
  const loadLow = useCallback(async () => {
    try { const r = await api<{ low: unknown[] }>('/api/reports/low-stock'); setLowCount(r.low.length) } catch { /* badge is optional */ }
  }, [])
  useEffect(() => {
    loadLow()
    const t = setInterval(loadLow, 120_000)
    return () => clearInterval(t)
  }, [loadLow, path])

  return (
    <SessionCtx.Provider value={{ user, shop }}>
      <div className="min-h-dvh md:pl-[92px]">
        {/* Side rail on tablets and laptops */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-[92px] flex-col items-center bg-ink-950 py-4 md:flex">
          <Link href="/sell" aria-label="Scillarick's POS" className="mb-3 block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/mark.png" alt="" width={56} height={56} className="h-14 w-14" />
          </Link>
          <nav className="no-scrollbar flex w-full flex-1 flex-col gap-0.5 overflow-y-auto px-2" aria-label="Main">
            {items.map(i => <RailLink key={i.href} item={i} active={path.startsWith(i.href)} badge={i.href === '/inventory' ? lowCount : 0} />)}
          </nav>
          <button onClick={() => setMenu(true)} aria-label="Account"
            className="mt-2 flex w-[76px] flex-col items-center gap-1 rounded-xl py-2 text-ink-300 hover:bg-ink-800 hover:text-ivory">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-gold/20 text-[15px] font-semibold text-gold-300">{user.name.slice(0, 1).toUpperCase()}</span>
            <span className="max-w-full truncate text-[11px]">{user.name.split(' ')[0]}</span>
          </button>
        </aside>

        {/* Top bar on phones */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 bg-ink-950 px-4 pt-[env(safe-area-inset-top)] md:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/mark.png" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
            <span className="truncate font-display text-[21px] font-semibold text-gold-300">Scillarick&apos;s</span>
          </div>
          <span className="max-w-[40%] shrink-0 truncate text-[12.5px] text-ink-300">{user.name.split(' ')[0]} · {ROLE_LABEL[user.role]}</span>
        </header>

        <main className="px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-5 md:px-7 md:pb-8 md:pt-7">{children}</main>

        {/* Bottom tabs on phones */}
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-white/10 bg-ink-950 pb-[env(safe-area-inset-bottom)] md:hidden">
          {tabs.map(i => {
            const active = path.startsWith(i.href)
            return (
              <Link key={i.href} href={i.href} aria-current={active ? 'page' : undefined} className={tabClass(active)}>
                {active && <span className="absolute inset-x-5 top-0 h-[2px] rounded-b bg-gold" />}
                <i.icon size={22} strokeWidth={1.7} />
                <span className="max-w-full truncate px-1">{i.label}</span>
                {i.href === '/inventory' && lowCount > 0 && <span className="absolute right-[24%] top-2 h-2.5 w-2.5 rounded-full bg-warn ring-2 ring-ink-950" />}
              </Link>
            )
          })}
          {overflow.length > 0 && (() => {
            const active = more || overflow.some(i => path.startsWith(i.href))
            return (
              <button onClick={() => setMore(true)} aria-label="More pages" className={tabClass(active)}>
                {active && <span className="absolute inset-x-5 top-0 h-[2px] rounded-b bg-gold" />}
                <Ellipsis size={22} strokeWidth={1.7} />
                <span>More</span>
              </button>
            )
          })()}
          <button onClick={() => setMenu(true)} aria-label={`Account: ${user.name}`} className={tabClass(menu)}>
            {menu && <span className="absolute inset-x-5 top-0 h-[2px] rounded-b bg-gold" />}
            <span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-gold text-[13px] font-bold text-ink-950">{user.name.slice(0, 1).toUpperCase()}</span>
            <span className="max-w-full truncate px-1">{user.name.split(' ')[0]}</span>
          </button>
        </nav>

        <Modal open={more} onClose={() => setMore(false)} title="More">
          <div className="grid grid-cols-2 gap-3">
            {overflow.map(i => (
              <Link key={i.href} href={i.href} onClick={() => setMore(false)}
                className={`flex flex-col items-start gap-3 rounded-2xl border px-4 py-4 ${path.startsWith(i.href) ? 'border-ink bg-ink text-gold-300' : 'border-line-strong bg-ivory text-ink'}`}>
                <i.icon size={24} strokeWidth={1.6} />
                <span className="text-[15px] font-semibold">{i.label}</span>
              </Link>
            ))}
          </div>
        </Modal>
      </div>

      <AccountModal open={menu} onClose={() => setMenu(false)} user={user} shop={shop} />
    </SessionCtx.Provider>
  )
}

/** One bottom tab: a 56px-high target, icon over label. */
const tabClass = (active: boolean) =>
  `relative flex min-h-[58px] min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors active:bg-white/5 ${active ? 'text-gold-300' : 'text-ink-300'}`

function RailLink({ item, active, badge }: { item: Item; active: boolean; badge: number }) {
  return (
    <Link href={item.href} aria-current={active ? 'page' : undefined}
      className={`relative flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[11.5px] font-medium transition
        ${active ? 'bg-ink-800 text-gold-300' : 'text-ink-300 hover:bg-ink-900 hover:text-ivory'}`}>
      {active && <span className="absolute left-[-8px] top-3 h-7 w-[3px] rounded-r bg-gold" />}
      <item.icon size={22} strokeWidth={1.7} />
      {item.label}
      {badge > 0 && (
        <span className="absolute right-2 top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-warn px-1 text-[10.5px] font-bold text-white">{badge > 99 ? '99+' : badge}</span>
      )}
    </Link>
  )
}

function AccountModal({ open, onClose, user, shop }: { open: boolean; onClose: () => void; user: User; shop: ShopInfo }) {
  const toast = useToast()
  const [mode, setMode] = useState<'menu' | 'pin'>('menu')
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => { if (!open) { setMode('menu'); setCurrent(''); setNext(''); setErr(null) } }, [open])

  async function signOut() {
    await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {})
    window.location.href = '/login'
  }

  async function changePin(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null)
    try {
      await api('/api/auth/pin', { body: { current, next } })
      toast('PIN changed.', 'ok'); onClose()
    } catch (x) { setErr(errorText(x)) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title={mode === 'menu' ? user.name : 'Change my PIN'}>
      {mode === 'menu' ? (
        <div className="space-y-2">
          <p className="mb-4 text-[14px] text-ink-400">{ROLE_LABEL[user.role]} · {shop.shop_name}</p>
          <button onClick={() => setMode('pin')} className="btn-quiet w-full justify-start"><KeyRound size={18} /> Change my PIN</button>
          <InstallButton className="justify-start" />
          <button onClick={signOut} className="btn-primary w-full justify-start"><Lock size={18} /> Lock &amp; sign out</button>
        </div>
      ) : (
        <form onSubmit={changePin} className="space-y-4" autoComplete="off">
          <Field label="Current PIN"><input className="input" type="password" inputMode="numeric" maxLength={8} value={current} onChange={e => setCurrent(e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="New PIN" hint={user.role === 'cashier' ? '4–8 digits. Avoid 0000 or 1234.' : '6–8 digits. Avoid 123456 or repeated digits.'}>
            <input className="input" type="password" inputMode="numeric" maxLength={8} value={next} onChange={e => setNext(e.target.value.replace(/\D/g, ''))} />
          </Field>
          {err && <p role="alert" className="text-[14px] font-medium text-bad">{err}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => setMode('menu')} className="btn-quiet flex-1">Back</button>
            <button disabled={busy || current.length < 4 || next.length < 4} className="btn-primary flex-1">{busy ? <Spinner /> : 'Save PIN'}</button>
          </div>
        </form>
      )}
    </Modal>
  )
}
