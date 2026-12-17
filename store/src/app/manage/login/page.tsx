import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { LoginForm } from '../../../components/manage'
import { getStaff } from '../../../lib/staff'

export const metadata: Metadata = { title: 'Staff sign in', robots: { index: false } }

export default async function Login() {
  if (await getStaff()) redirect('/manage')
  return (
    <main className="mx-auto max-w-sm px-5 py-16">
      <h1 className="h-section">Online shop, staff</h1>
      <p className="mt-1 text-ink-500">Use your till username and PIN.</p>
      <LoginForm />
    </main>
  )
}
