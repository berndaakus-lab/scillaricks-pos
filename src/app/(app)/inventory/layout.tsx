import { requirePerm } from '@/lib/guard'

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requirePerm('inventory')
  return children
}
