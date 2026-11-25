'use client'
import { createContext, useContext } from 'react'
import { can, type Perm } from '@/lib/permissions'
import type { ShopInfo, User } from '@/lib/types'

type Ctx = { user: User; shop: ShopInfo }
export const SessionCtx = createContext<Ctx | null>(null)

export function useSession() {
  const c = useContext(SessionCtx)
  if (!c) throw new Error('useSession must be used inside the app shell')
  return { ...c, can: (p: Perm) => can(c.user, p) }
}
