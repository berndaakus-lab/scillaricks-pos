import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/session'
import { getShop } from '@/lib/sales'
import { AppShell } from '@/components/app-shell'

// Everything behind the login. The cookie is re-checked against the database here,
// so a deactivated login is thrown out at the next page load.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login?expired=1')
  const shop = await getShop()
  return <AppShell user={user} shop={shop}>{children}</AppShell>
}
