// Online payments in Naira through Paystack. The Worker starts a payment and
// checks it on the server, so the browser cannot mark its own order as paid.
// Payment records live in D1 like the catalogue; local dev and tests use the
// in-memory store below.

export type PaymentStatus = 'pending' | 'paid' | 'failed'

export interface PaymentRecord {
  reference: string
  email: string
  amount: number
  status: PaymentStatus
  gatewayRef: string
  createdAt: number
  paidAt?: number
}

export interface PaymentsRepo {
  create(record: PaymentRecord): Promise<void>
  get(reference: string): Promise<PaymentRecord | null>
  findByGatewayRef(gatewayRef: string): Promise<PaymentRecord | null>
  setGatewayRef(reference: string, gatewayRef: string): Promise<void>
  setStatus(reference: string, status: PaymentStatus, paidAt?: number): Promise<void>
}

const schema = [
  'CREATE TABLE IF NOT EXISTS payments (reference TEXT PRIMARY KEY, email TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT \'pending\', gateway_ref TEXT NOT NULL, created_at INTEGER NOT NULL, paid_at INTEGER)',
  'CREATE INDEX IF NOT EXISTS payments_gateway_ref ON payments (gateway_ref)',
]

const ensured = new WeakMap<D1Database, Promise<void>>()

function ensureSchema(db: D1Database) {
  let ready = ensured.get(db)
  if (!ready) {
    ready = db
      .batch(schema.map((sql) => db.prepare(sql)))
      .then(() => undefined)
      .catch((error) => {
        ensured.delete(db)
        throw error
      })
    ensured.set(db, ready)
  }
  return ready
}

interface Row {
  reference: string
  email: string
  amount: number
  status: string
  gateway_ref: string
  created_at: number
  paid_at: number | null
}

const toRecord = (row: Row): PaymentRecord => ({
  reference: row.reference,
  email: row.email,
  amount: Math.max(0, Math.round(Number(row.amount) || 0)),
  status: row.status === 'paid' || row.status === 'failed' ? row.status : 'pending',
  gatewayRef: row.gateway_ref,
  createdAt: Number(row.created_at) || 0,
  paidAt: row.paid_at ? Number(row.paid_at) : undefined,
})

export function d1Payments(db: D1Database): PaymentsRepo {
  return {
    async create(record) {
      await ensureSchema(db)
      await db
        .prepare('INSERT INTO payments (reference, email, amount, status, gateway_ref, created_at, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(record.reference, record.email, record.amount, record.status, record.gatewayRef, record.createdAt, record.paidAt ?? null)
        .run()
    },

    async get(reference) {
      await ensureSchema(db)
      const row = await db.prepare('SELECT * FROM payments WHERE reference = ?').bind(reference).first<Row>()
      return row ? toRecord(row) : null
    },

    async findByGatewayRef(gatewayRef) {
      await ensureSchema(db)
      const row = await db.prepare('SELECT * FROM payments WHERE gateway_ref = ?').bind(gatewayRef).first<Row>()
      return row ? toRecord(row) : null
    },

    async setGatewayRef(reference, gatewayRef) {
      await ensureSchema(db)
      await db.prepare('UPDATE payments SET gateway_ref = ? WHERE reference = ?').bind(gatewayRef, reference).run()
    },

    async setStatus(reference, status, paidAt) {
      await ensureSchema(db)
      await db
        .prepare('UPDATE payments SET status = ?, paid_at = COALESCE(?, paid_at) WHERE reference = ?')
        .bind(status, paidAt ?? null, reference)
        .run()
    },
  }
}

/** Shared in-memory store for local dev and tests. */
export function createMemoryPayments(): PaymentsRepo {
  const records = new Map<string, PaymentRecord>()
  return {
    async create(record) {
      records.set(record.reference, { ...record })
    },
    async get(reference) {
      const record = records.get(reference)
      return record ? { ...record } : null
    },
    async findByGatewayRef(gatewayRef) {
      for (const record of records.values()) {
        if (record.gatewayRef === gatewayRef) return { ...record }
      }
      return null
    },
    async setGatewayRef(reference, gatewayRef) {
      const record = records.get(reference)
      if (record) records.set(reference, { ...record, gatewayRef })
    },
    async setStatus(reference, status, paidAt) {
      const record = records.get(reference)
      if (record) records.set(reference, { ...record, status, paidAt: paidAt ?? record.paidAt })
    },
  }
}

const PAYSTACK_API = 'https://api.paystack.co'

/** Starts a hosted Paystack checkout page in Naira. The amount is in kobo. */
export async function initializePayment(
  secret: string,
  input: { email: string; amountKobo: number; reference: string; callbackUrl: string },
): Promise<{ url: string } | { error: string }> {
  let response: Response
  try {
    response = await fetch(`${PAYSTACK_API}/transaction/initialize`, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        email: input.email,
        amount: input.amountKobo,
        currency: 'NGN',
        reference: input.reference,
        callback_url: input.callbackUrl,
      }),
    })
  } catch {
    return { error: 'Paystack could not be reached.' }
  }
  const body = (await response.json().catch(() => null)) as { status?: boolean; message?: string; data?: { authorization_url?: string } } | null
  if (!response.ok || !body?.status || !body.data?.authorization_url) {
    return { error: body?.message || 'Paystack did not start the payment.' }
  }
  return { url: body.data.authorization_url }
}

/** Asks Paystack what happened to a payment. Null means the check failed. */
export async function verifyPayment(secret: string, reference: string): Promise<{ state: string; amount: number; currency: string } | null> {
  let response: Response
  try {
    response = await fetch(`${PAYSTACK_API}/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { authorization: `Bearer ${secret}` },
    })
  } catch {
    return null
  }
  const body = (await response.json().catch(() => null)) as {
    status?: boolean
    data?: { status?: string; amount?: number; currency?: string }
  } | null
  if (!response.ok || !body?.status || !body.data) return null
  return {
    state: String(body.data.status ?? '').toLowerCase(),
    amount: Math.round(Number(body.data.amount) || 0),
    currency: String(body.data.currency ?? '').toUpperCase(),
  }
}

/** Paystack signs each webhook body with HMAC-SHA512 using the secret key. */
export async function validWebhookSignature(secret: string, rawBody: string, signature: string | undefined) {
  if (!secret || !signature) return false
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody)))
  let expected = ''
  for (const byte of mac) expected += byte.toString(16).padStart(2, '0')
  const given = signature.trim().toLowerCase()
  if (expected.length !== given.length) return false
  let difference = 0
  for (let index = 0; index < expected.length; index += 1) difference |= expected.charCodeAt(index) ^ given.charCodeAt(index)
  return difference === 0
}
