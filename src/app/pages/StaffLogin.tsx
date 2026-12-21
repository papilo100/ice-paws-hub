import { ArrowRight, KeyRound, ShieldCheck, ShoppingCart, Store } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'

import { homeForRole, roleScope } from '../../data/staff'
import { Button, inputClass } from '../components/ui'
import { Logo } from '../components/Nav'
import { useSession } from '../lib/session'

export function StaffLogin() {
  const { user, signIn } = useSession()
  const location = useLocation()
  const [passcode, setPasscode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={homeForRole(user.role)} replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError((await signIn(passcode)) ?? '')
    setBusy(false)
  }

  return (
    <div className="min-h-dvh bg-bg">
      <div className="mx-auto flex min-h-dvh max-w-[1040px] flex-col justify-center px-4 py-10 sm:px-8 sm:py-12">
        <div className="flex items-center justify-between">
          <Logo />
          <a href="/" className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-line-strong px-4 text-[13.5px] transition-colors hover:border-fg">
            <Store className="size-3.5" />
            The shop
          </a>
        </div>

        <div className="mt-8 grid gap-8 sm:mt-10 sm:gap-10 lg:grid-cols-[1fr_380px] lg:gap-16">
          <div>
            <p className="text-[14px] text-muted">Staff</p>
            <h1 className="font-display mt-2 text-[32px] leading-[1.03] sm:text-[46px] lg:text-[58px]">Sign in to the till or the admin desk</h1>
            <p className="mt-5 max-w-lg text-[16px] leading-relaxed text-muted">
              Two keys, two doors. The admin desk runs the shop; the till rings up sales. Customers never sign in here — they shop, add to the bag, check out and pay on the storefront.
            </p>

            <ul className="mt-8 grid gap-3 sm:grid-cols-2">
              {(['admin', 'cashier'] as const).map((role) => (
                <li key={role} className="rounded-card border border-line bg-surface p-4">
                  <span className="flex items-center gap-2 text-[14px] font-medium">
                    {role === 'admin' ? <ShieldCheck className="size-4" /> : <ShoppingCart className="size-4" />}
                    {role === 'admin' ? 'Admin key' : 'Till key'}
                  </span>
                  <span className="mt-2 block text-[12.5px] leading-relaxed text-muted">{roleScope[role]}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[13px] leading-relaxed text-faint">
              Your key is checked by the server, not by this page, and is never stored here — so there is nothing on this screen to copy and no way in from the browser alone.
            </p>
          </div>

          <form onSubmit={submit} className="h-fit rounded-card border border-line bg-surface p-6">
            <h2 className="flex items-center gap-2 text-[16px] font-medium">
              <KeyRound className="size-4" />
              Staff sign in
            </h2>
            <label className="mt-5 block">
              <span className="mb-1.5 block text-[13px] font-medium">Passcode</span>
              <input
                type="password"
                required
                className={inputClass}
                value={passcode}
                onChange={(event) => {
                  setPasscode(event.target.value)
                  setError('')
                }}
                autoComplete="current-password"
                placeholder="••••••••"
              />
            </label>
            {error && <p className="mt-3 text-[13px] text-accent">{error}</p>}
            <Button type="submit" className="mt-5 w-full" disabled={busy}>
              {busy ? 'Checking…' : 'Sign in'}
              {!busy && <ArrowRight />}
            </Button>
            <p className="mt-4 text-[12.5px] leading-relaxed text-faint">
              {location.state && (location.state as { from?: string }).from
                ? 'You were sent here from a staff page.'
                : 'The admin key opens the admin desk and the till. The till key opens the till alone.'}
            </p>
          </form>
        </div>
      </div>
    </div>
  )
}
