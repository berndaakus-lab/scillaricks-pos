'use client'
import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { recordPayment, signIn } from '../app/manage/actions'

export function LoginForm() {
  const [state, action, busy] = useActionState(signIn, { error: null })
  return (
    <form action={action} className="panel mt-5 flex flex-col gap-3">
      <label className="flex flex-col gap-1 font-semibold">Username
        <input className="field" name="username" autoComplete="username" autoCapitalize="none" required />
      </label>
      <label className="flex flex-col gap-1 font-semibold">PIN
        <input className="field" name="pin" type="password" inputMode="numeric" autoComplete="current-password" required />
      </label>
      {state.error && <p role="alert" className="font-semibold text-bad">{state.error}</p>}
      <button className="btn-dark" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  )
}

export function PaymentForm({ id, total, momo }: { id: string; total: string; momo: boolean }) {
  const [state, action, busy] = useActionState(recordPayment, { error: null })
  const [method, setMethod] = useState<'momo' | 'cash'>(momo ? 'momo' : 'cash')
  const [reference, setReference] = useState('')
  return (
    <form action={action} className="mt-3 flex flex-wrap items-end gap-3 border-t border-line pt-3">
      <input type="hidden" name="id" value={id} />
      <label className="font-semibold">Money received by
        <select className="field" name="method" value={method} onChange={e => setMethod(e.target.value as 'momo' | 'cash')}>
          <option value="momo">Mobile Money</option>
          <option value="cash">Cash</option>
        </select>
      </label>
      {method === 'momo' && (
        <label className="flex-[1_1_200px] font-semibold">Transaction ID from the MoMo message
          <input className="field" name="reference" required minLength={6} maxLength={60} autoComplete="off" value={reference} onChange={e => setReference(e.target.value)} />
        </label>
      )}
      <button className="btn-pay" disabled={busy}>{busy ? 'Saving…' : `I received ${total}`}</button>
      {method === 'cash' && <p className="w-full text-[13px] text-ink-500">Cash from a delivery is not counted in the till&apos;s cash drawer.</p>}
      {state.error && <p role="alert" className="w-full font-semibold text-bad">{state.error}</p>}
    </form>
  )
}

/** A submit button that can ask "are you sure?" first and shows that it is working. */
export function SubmitButton({ children, className, confirm: question }: { children: React.ReactNode; className?: string; confirm?: string }) {
  const { pending } = useFormStatus()
  return (
    <button className={className} disabled={pending} onClick={e => { if (question && !window.confirm(question)) e.preventDefault() }}>
      {pending ? 'Saving…' : children}
    </button>
  )
}
