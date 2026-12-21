import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'

import { homeForRole, type Role, type StaffUser } from '../../data/staff'

// The session is the Worker's: it checks the passcode and sets an HttpOnly
// cookie. This provider only mirrors what the server reports, so editing browser
// storage cannot sign anyone in.

interface SessionState {
  user: StaffUser | null
  ready: boolean
  signIn: (passcode: string) => Promise<string | null>
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionState | null>(null)

async function fetchSession(): Promise<StaffUser | null> {
  try {
    const response = await fetch('/api/staff/session', { credentials: 'same-origin', headers: { accept: 'application/json' } })
    if (!response.ok) return null
    const data = (await response.json()) as { user?: StaffUser }
    return data.user ?? null
  } catch {
    return null
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StaffUser | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let live = true
    fetchSession().then((session) => {
      if (!live) return
      setUser(session)
      setReady(true)
    })
    return () => {
      live = false
    }
  }, [])

  const signIn = useCallback(async (passcode: string) => {
    try {
      const response = await fetch('/api/staff/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ passcode }),
      })
      const data = (await response.json().catch(() => ({}))) as { user?: StaffUser; error?: string }
      if (!response.ok || !data.user) return data.error ?? 'That passcode was not accepted.'
      setUser(data.user)
      return null
    } catch {
      return 'Could not reach the server. Try again.'
    }
  }, [])

  const signOut = useCallback(async () => {
    setUser(null)
    await fetch('/api/staff/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => null)
  }, [])

  const value = useMemo<SessionState>(() => ({ user, ready, signIn, signOut }), [user, ready, signIn, signOut])
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession outside SessionProvider')
  return ctx
}

/**
 * Route guard for the back office. It waits for the server's answer, then sends
 * a signed-out visitor to the staff sign-in. The Worker also refuses to serve
 * /admin and /pos without a session, so this is the friendly half of the check,
 * not the only one.
 */
export function RequireRole({ allow, children }: { allow: Role[]; children: ReactNode }) {
  const { user, ready } = useSession()
  const location = useLocation()

  if (!ready) return <p className="grid min-h-dvh place-items-center text-[13px] text-muted">Checking access…</p>
  if (!user) return <Navigate to="/staff" replace state={{ from: location.pathname }} />
  if (!allow.includes(user.role)) return <Navigate to={homeForRole(user.role)} replace />
  return <>{children}</>
}
