// Staff roles. Who may sign in is decided by the Worker (src/worker/auth.ts):
// it checks a passcode held as a server secret and answers with a signed,
// HttpOnly session cookie. Nothing in this file grants access, and no passcode
// ships in the bundle.
export type Role = 'admin' | 'cashier'

export interface StaffUser {
  role: Role
  name: string
  email: string
}

export const roleLabel: Record<Role, string> = { admin: 'Admin', cashier: 'Cashier' }

export const roleScope: Record<Role, string> = {
  admin: 'Whole shop: the storefront, the admin desk and the point of sale.',
  cashier: 'Point of sale only: ring up sales, take payment and print receipts.',
}

/** Where a role lands after signing in. */
export const homeForRole = (role: Role) => (role === 'admin' ? '/admin' : '/pos')
