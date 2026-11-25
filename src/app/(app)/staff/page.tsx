'use client'
import { useState } from 'react'
import { KeyRound, Plus, ShieldOff } from 'lucide-react'
import { useSession } from '@/components/session-context'
import { Badge, ErrorBox, Field, Modal, PageHeader, Spinner, useToast } from '@/components/ui'
import { api, errorText, fmtDateTime, useApi } from '@/lib/client'
import { ROLE_LABEL, type Role } from '@/lib/permissions'
import type { StaffRow } from '@/lib/types'

const ROLE_HELP: Record<Role, string> = {
  cashier: 'Sells and takes payment. Sees their own sales. Needs a manager PIN to void.',
  manager: 'Everything a cashier does, plus stock, products, discounts, voids and reports.',
  owner: 'Everything, including staff, settings and profit figures.',
}

export default function StaffPage() {
  const { user } = useSession()
  const { data, error, loading, reload } = useApi<{ staff: StaffRow[] }>('/api/staff')
  const [editing, setEditing] = useState<StaffRow | 'new' | null>(null)

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Staff" sub="Everyone who can sign in to the till." actions={<button onClick={() => setEditing('new')} className="btn-gold"><Plus size={19} /> Add person</button>} />
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      <div className="card overflow-hidden">
        {loading && !data ? <div className="grid place-items-center py-14 text-ink-400"><Spinner size={26} /></div> : (
          <ul className="divide-y divide-line">
            {data?.staff.map(s => {
              const locked = s.locked_until && new Date(s.locked_until) > new Date()
              return (
                <li key={s.id}>
                  <button onClick={() => setEditing(s)} className="flex w-full items-center gap-4 px-4 py-4 text-left hover:bg-paper">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gold-100 font-display text-[22px] font-semibold text-gold-800">{s.name.slice(0, 1).toUpperCase()}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[16px] font-semibold">{s.name}{s.id === user.id && <span className="font-normal text-ink-400"> (you)</span>}</p>
                      <p className="text-[13px] text-ink-400">@{s.username}{s.last_login_at ? ` · last in ${fmtDateTime(s.last_login_at)}` : ' · never signed in'}</p>
                    </div>
                    {locked && <Badge tone="warn">Locked</Badge>}
                    {!s.is_active && <Badge tone="bad">Disabled</Badge>}
                    <Badge tone={s.role === 'owner' ? 'gold' : 'neutral'}>{ROLE_LABEL[s.role]}</Badge>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <StaffEditor row={editing} me={user.id} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />
    </div>
  )
}

function StaffEditor({ row, me, onClose, onSaved }: { row: StaffRow | 'new' | null; me: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const isNew = row === 'new'
  const s = row && row !== 'new' ? row : null
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [role, setRole] = useState<Role>('cashier')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const key = isNew ? 'new' : s?.id ?? ''
  const [lastKey, setLastKey] = useState('')
  if (key !== lastKey) { setLastKey(key); setName(s?.name ?? ''); setUsername(s?.username ?? ''); setRole(s?.role ?? 'cashier'); setPin(''); setErr(null) }

  const isSelf = s?.id === me
  const promoting = !!s && s.role === 'cashier' && role !== 'cashier'
  const minPin = role === 'cashier' ? 4 : 6

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setErr(null)
    try { await fn(); toast(ok, 'ok'); onSaved() } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  const save = () => isNew
    ? run(() => api('/api/staff', { body: { name, username, role, pin } }), 'Person added.')
    : run(() => api(`/api/staff/${s!.id}`, { method: 'PATCH', body: { name, ...(isSelf ? {} : { role }), ...(pin ? { pin } : {}) } }), 'Saved.')

  const patch = (body: object, ok: string) => run(() => api(`/api/staff/${s!.id}`, { method: 'PATCH', body }), ok)

  return (
    <Modal open={!!row} onClose={onClose} title={isNew ? 'Add a person' : s?.name}
      footer={<button onClick={save} disabled={busy || !name.trim() || (isNew && (!username || pin.length < minPin)) || (promoting && pin.length < 6)} className="btn-primary w-full">{busy ? <Spinner /> : isNew ? 'Add person' : 'Save'}</button>}>
      <div className="space-y-4">
        <Field label="Full name"><input className="input" value={name} onChange={e => setName(e.target.value)} /></Field>
        {isNew && <Field label="Username" hint="Used to sign in. Lower case letters and numbers, e.g. ama."><input className="input" value={username} onChange={e => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))} autoCapitalize="none" /></Field>}
        {!isSelf && (
          <div>
            <span className="label">Role</span>
            <div className="grid gap-2">
              {(['cashier', 'manager', 'owner'] as const).map(r => (
                <button key={r} onClick={() => setRole(r)} aria-pressed={role === r} type="button"
                  className={`rounded-xl border px-4 py-3 text-left ${role === r ? 'border-ink bg-ink text-ivory' : 'border-line-strong bg-ivory'}`}>
                  <span className="block text-[15px] font-semibold">{ROLE_LABEL[r]}</span>
                  <span className={`block text-[12.5px] ${role === r ? 'text-ink-300' : 'text-ink-400'}`}>{ROLE_HELP[r]}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <Field label={isNew ? 'PIN' : promoting ? 'New PIN (required for this role)' : 'Reset PIN (leave empty to keep)'}
          hint={role === 'cashier' ? '4–8 digits. Not 0000 or 1234.' : '6–8 digits. Not 123456 or repeated digits.'}>
          <input className="input tracking-[0.4em]" type="password" inputMode="numeric" maxLength={8} autoComplete="new-password" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
        </Field>
        {err && <p role="alert" className="text-[14px] font-medium text-bad">{err}</p>}

        {s && !isNew && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {s.locked_until && new Date(s.locked_until) > new Date() && <button onClick={() => patch({ unlock: true }, 'Unlocked.')} disabled={busy} className="btn-quiet btn-sm"><KeyRound size={16} /> Unlock login</button>}
            {!isSelf && <button onClick={() => patch({ is_active: !s.is_active }, s.is_active ? 'Disabled. They are signed out.' : 'Enabled.')} disabled={busy} className="btn-quiet btn-sm text-bad"><ShieldOff size={16} /> {s.is_active ? 'Disable login' : 'Enable login'}</button>}
          </div>
        )}
      </div>
    </Modal>
  )
}
