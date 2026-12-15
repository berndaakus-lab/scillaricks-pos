// What each role may do. Checked on the server for every request (src/lib/api.ts);
// the UI only uses this to hide buttons, it is not the protection.
export type Role = 'owner' | 'manager' | 'cashier'

export type Perm =
  | 'sell'        // ring up sales, take payment
  | 'sales:all'   // see every sale, not just their own today
  | 'void'        // void a sale without anyone else's PIN
  | 'discount'    // give a discount
  | 'credit'      // sell on credit, add old debts, undo a cash repayment
  | 'inventory'   // see stock, receive, adjust
  | 'products'    // add / edit products, prices, sizes
  | 'reports'     // dashboard
  | 'profit'      // costs and profit figures
  | 'staff'       // manage staff and PINs
  | 'settings'    // shop settings
  | 'backdate'    // enter a sale that happened on an earlier day

const MANAGER: Perm[] = ['sell', 'sales:all', 'void', 'discount', 'credit', 'inventory', 'products', 'reports']

export const ROLE_PERMS: Record<Role, readonly Perm[]> = {
  cashier: ['sell'],
  manager: MANAGER,
  owner: [...MANAGER, 'profit', 'staff', 'settings', 'backdate'],
}

export const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', manager: 'Manager', cashier: 'Cashier' }

export function can(user: { role: Role } | null | undefined, perm: Perm): boolean {
  return !!user && ROLE_PERMS[user.role].includes(perm)
}
