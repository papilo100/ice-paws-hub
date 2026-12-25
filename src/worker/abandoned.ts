// Abandoned bag recovery. A customer's saved bag is stored on the server with a
// secret token so a nudge (email or WhatsApp) can link back to it. The bag is
// removed once the customer checks out.

export interface AbandonedBagItem {
  slug: string
  option?: string
  quantity: number
  name?: string
  price?: number
}

export interface AbandonedBag {
  token: string
  email: string
  phone: string
  items: AbandonedBagItem[]
  createdAt: string
  notifiedAt?: string
}

export interface AbandonedBagsRepo {
  create(bag: AbandonedBag): Promise<void>
  get(token: string): Promise<AbandonedBag | null>
  listUnnotified(olderThanIso: string): Promise<AbandonedBag[]>
  markNotified(token: string, at: string): Promise<void>
  remove(token: string): Promise<void>
}

const schema = [
  'CREATE TABLE IF NOT EXISTS abandoned_bags (token TEXT PRIMARY KEY, data TEXT NOT NULL, created_at INTEGER NOT NULL, notified_at INTEGER)',
  'CREATE INDEX IF NOT EXISTS abandoned_bags_created_at ON abandoned_bags (created_at DESC)',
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

export function d1AbandonedBags(db: D1Database): AbandonedBagsRepo {
  return {
    async create(bag) {
      await ensureSchema(db)
      const created = Date.parse(bag.createdAt) || Date.now()
      await db
        .prepare('INSERT OR REPLACE INTO abandoned_bags (token, data, created_at, notified_at) VALUES (?, ?, ?, ?)')
        .bind(bag.token, JSON.stringify(bag), created, bag.notifiedAt ? Date.parse(bag.notifiedAt) : null)
        .run()
    },
    async get(token) {
      await ensureSchema(db)
      const row = await db.prepare('SELECT data FROM abandoned_bags WHERE token = ?').bind(token).first<{ data: string }>()
      if (!row?.data) return null
      try {
        return JSON.parse(row.data) as AbandonedBag
      } catch {
        return null
      }
    },
    async listUnnotified(olderThanIso) {
      await ensureSchema(db)
      const cutoff = Date.parse(olderThanIso) || Date.now()
      const rows = await db.prepare('SELECT data FROM abandoned_bags WHERE notified_at IS NULL AND created_at < ?').bind(cutoff).all<{ data: string }>()
      const bags: AbandonedBag[] = []
      for (const row of rows.results ?? []) {
        try {
          bags.push(JSON.parse(row.data) as AbandonedBag)
        } catch {
          // Skip broken rows.
        }
      }
      return bags
    },
    async markNotified(token, at) {
      await ensureSchema(db)
      const row = await db.prepare('SELECT data FROM abandoned_bags WHERE token = ?').bind(token).first<{ data: string }>()
      if (!row?.data) return
      try {
        const bag = JSON.parse(row.data) as AbandonedBag
        bag.notifiedAt = at
        const created = Date.parse(bag.createdAt) || Date.now()
        await db
          .prepare('UPDATE abandoned_bags SET data = ?, notified_at = ? WHERE token = ?')
          .bind(JSON.stringify(bag), Date.parse(at) || Date.now(), token)
          .run()
        void created
      } catch {
        // Best effort.
      }
    },
    async remove(token) {
      await ensureSchema(db)
      await db.prepare('DELETE FROM abandoned_bags WHERE token = ?').bind(token).run()
    },
  }
}

export function createMemoryAbandonedBags(): AbandonedBagsRepo {
  const records = new Map<string, AbandonedBag>()
  return {
    async create(bag) {
      records.set(bag.token, { ...bag, items: bag.items.map((item) => ({ ...item })) })
    },
    async get(token) {
      const record = records.get(token)
      return record ? { ...record, items: record.items.map((item) => ({ ...item })) } : null
    },
    async listUnnotified(olderThanIso) {
      const cutoff = Date.parse(olderThanIso) || Date.now()
      return [...records.values()]
        .filter((bag) => !bag.notifiedAt && Date.parse(bag.createdAt) < cutoff)
        .map((bag) => ({ ...bag, items: bag.items.map((item) => ({ ...item })) }))
    },
    async markNotified(token, at) {
      const record = records.get(token)
      if (record) record.notifiedAt = at
    },
    async remove(token) {
      records.delete(token)
    },
  }
}