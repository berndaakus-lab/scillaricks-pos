'use client'
import { useActionState } from 'react'
import { useFormStatus } from 'react-dom'
import { signIn } from '../app/manage/actions'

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

/** A submit button that can ask "are you sure?" first and shows that it is working. */
export function SubmitButton({ children, className, confirm: question }: { children: React.ReactNode; className?: string; confirm?: string }) {
  const { pending } = useFormStatus()
  return (
    <button className={className} disabled={pending} onClick={e => { if (question && !window.confirm(question)) e.preventDefault() }}>
      {pending ? 'Saving…' : children}
    </button>
  )
}
