// Boarding and grooming enquiries. They are saved in D1 so the admin desk can
// read them from any device. Local dev and tests use the in-memory store below.
// No email is sent here: an email provider secret is needed for that.

export interface Enquiry {
  reference: string
  name: string
  email: string
  phone: string
  service: string
  serviceName: string
  petName: string
  petType: string
  startDate: string
  endDate: string
  notes: string
  createdAt: string
}

export interface EnquiriesRepo {
  create(enquiry: Enquiry): Promise<void>
  list(limit: number): Promise<Enquiry[]>
}

const schema = [
  'CREATE TABLE IF NOT EXISTS enquiries (reference TEXT PRIMARY KEY, data TEXT NOT NULL, created_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS enquiries_created_at ON enquiries (created_at DESC)',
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

export function d1Enquiries(db: D1Database): EnquiriesRepo {
  return {
    async create(enquiry) {
      await ensureSchema(db)
      const created = Date.parse(enquiry.createdAt) || Date.now()
      await db
        .prepare('INSERT OR REPLACE INTO enquiries (reference, data, created_at) VALUES (?, ?, ?)')
        .bind(enquiry.reference, JSON.stringify(enquiry), created)
        .run()
    },

    async list(limit) {
      await ensureSchema(db)
      const cap = Math.max(1, Math.min(200, Math.floor(limit) || 50))
      const rows = await db.prepare('SELECT data FROM enquiries ORDER BY created_at DESC LIMIT ?').bind(cap).all<{ data: string }>()
      const enquiries: Enquiry[] = []
      for (const row of rows.results ?? []) {
        try {
          enquiries.push(JSON.parse(row.data) as Enquiry)
        } catch {
          // A broken row is skipped instead of taking the desk down.
        }
      }
      return enquiries
    },
  }
}

/** Shared in-memory store for local dev and tests. */
export function createMemoryEnquiries(): EnquiriesRepo {
  const records = new Map<string, Enquiry>()
  return {
    async create(enquiry) {
      records.set(enquiry.reference, { ...enquiry })
    },
    async list(limit) {
      const cap = Math.max(1, Math.min(200, Math.floor(limit) || 50))
      return [...records.values()]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, cap)
        .map((enquiry) => ({ ...enquiry }))
    },
  }
}
