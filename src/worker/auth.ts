import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Context } from 'hono'

import type { Role, StaffUser } from '../data/staff'

// Staff access, checked on the server. The passcodes live in Worker secrets and
// never ship in the page bundle; a correct passcode is swapped for an HttpOnly
// cookie signed with SESSION_SECRET, which page scripts cannot read or forge.
export type StaffEnv = {
  ADMIN_PASSCODE?: string
  CASHIER_PASSCODE?: string
  SESSION_SECRET?: string
}

type Session = StaffUser & { exp: number }
// Generic over the bindings so the Worker's own env (which also has ASSETS) fits.
type StaffContext<E extends StaffEnv> = Context<{ Bindings: E }>

export type LoginResult = { user: StaffUser } | { error: string; status: 400 | 401 | 429 | 503 }

const COOKIE = 'ip_staff'
const TTL_SECONDS = 8 * 60 * 60
const MAX_FAILURES = 8
const FAILURE_WINDOW_MS = 10 * 60 * 1000

// The account each passcode signs in as. Nothing about access depends on these;
// they are only what the admin desk and the receipts show.
const identities: Record<Role, Pick<StaffUser, 'name' | 'email'>> = {
  admin: { name: 'Ife Adeyemi', email: 'admin@icepawshub.com' },
  cashier: { name: 'Tunde Bello', email: 'cashier@icepawshub.com' },
}

const encoder = new TextEncoder()

const toBase64url = (bytes: Uint8Array) => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const fromBase64url = (text: string) => {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

const hmacKey = (secret: string) =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])

/** Compares digests rather than the passcodes themselves, so the check does not leak length or prefix. */
async function passcodeMatches(attempt: string, expected: string) {
  const [left, right] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(attempt)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ])
  const a = new Uint8Array(left)
  const b = new Uint8Array(right)
  let difference = 0
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index]
  return difference === 0
}

const signingSecret = (env: StaffEnv) => env.SESSION_SECRET?.trim() ?? ''

const passcodeFor = (env: StaffEnv, role: Role) => (role === 'admin' ? env.ADMIN_PASSCODE : env.CASHIER_PASSCODE)?.trim()

// One small in-memory throttle per isolate: enough to make guessing a passcode
// slow, without needing storage.
const failures = new Map<string, { count: number; resetAt: number }>()
const clientKey = <E extends StaffEnv>(c: StaffContext<E>) =>
  c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for') ?? 'local'

/** Same-origin check for the staff mutations; a cross-site page cannot post a session change. */
export function sameOrigin<E extends StaffEnv>(c: StaffContext<E>) {
  const origin = c.req.header('origin')
  if (!origin) return true
  try {
    return new URL(origin).host === new URL(c.req.url).host
  } catch {
    return false
  }
}

export async function readSession<E extends StaffEnv>(c: StaffContext<E>): Promise<StaffUser | null> {
  const token = getCookie(c, COOKIE)
  const secret = signingSecret(c.env)
  if (!token || !secret) return null

  const [body, signature] = token.split('.')
  if (!body || !signature) return null

  try {
    const key = await hmacKey(secret)
    const signed = await crypto.subtle.verify('HMAC', key, fromBase64url(signature), encoder.encode(body))
    if (!signed) return null

    const payload = JSON.parse(new TextDecoder().decode(fromBase64url(body))) as Session
    if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) return null
    if (payload.role !== 'admin' && payload.role !== 'cashier') return null
    return { role: payload.role, name: String(payload.name), email: String(payload.email) }
  } catch {
    return null
  }
}

/** Sets the signed session cookie. `secure` follows the request, so local http still works. */
export async function startSession<E extends StaffEnv>(c: StaffContext<E>, user: StaffUser) {
  const secret = signingSecret(c.env)
  if (!secret) return
  const payload: Session = { ...user, exp: Math.floor(Date.now() / 1000) + TTL_SECONDS }
  const body = toBase64url(encoder.encode(JSON.stringify(payload)))
  const key = await hmacKey(secret)
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(body))

  setCookie(c, COOKIE, `${body}.${toBase64url(new Uint8Array(signature))}`, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: new URL(c.req.url).protocol === 'https:',
    maxAge: TTL_SECONDS,
  })
}

export function endSession<E extends StaffEnv>(c: StaffContext<E>) {
  deleteCookie(c, COOKIE, { path: '/', secure: new URL(c.req.url).protocol === 'https:' })
}

/** Checks a passcode against the two secrets and, when it matches, opens a session. */
export async function login<E extends StaffEnv>(c: StaffContext<E>, passcode: string): Promise<LoginResult> {
  const secret = signingSecret(c.env)
  if (!secret || !passcodeFor(c.env, 'admin')) {
    return { error: 'Staff sign-in is not configured on this server.', status: 503 }
  }

  const key = clientKey(c)
  const record = failures.get(key)
  if (record && record.resetAt > Date.now() && record.count >= MAX_FAILURES) {
    return { error: 'Too many attempts. Wait a few minutes and try again.', status: 429 }
  }

  if (!passcode.trim()) return { error: 'Enter the staff passcode.', status: 400 }

  let role: Role | null = null
  for (const candidate of ['admin', 'cashier'] as Role[]) {
    const expected = passcodeFor(c.env, candidate)
    if (expected && (await passcodeMatches(passcode, expected))) {
      role = candidate
      break
    }
  }

  if (!role) {
    const window = record && record.resetAt > Date.now() ? record : { count: 0, resetAt: Date.now() + FAILURE_WINDOW_MS }
    failures.set(key, { count: window.count + 1, resetAt: window.resetAt })
    return { error: 'That passcode was not accepted.', status: 401 }
  }

  failures.delete(key)
  const user: StaffUser = { role, ...identities[role] }
  await startSession(c, user)
  return { user }
}
