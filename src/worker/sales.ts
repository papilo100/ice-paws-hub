// Walk-in till sales. They are stored on the server in D1 so the admin desk and
// the till agree across devices, the same way online orders are.

export interface SaleLine {
  slug: string
  name: string
  price: number
  quantity: number
}

export interface SaleRecord {
  reference: string
  at: string
  lines: SaleLine[]
  total: number
  payment: 'cash' | 'card' | 'transfer'
  tendered?: number
  change?: number
  cashier: string
  cashierEmail: string
  orderMethod?: 'walk-in' | 'online'
  refunded?: boolean
  refundedAt?: string
}

export interface SalesRepo {
  create(sale: SaleRecord): Promise<void>
  get(reference: string): Promise<SaleRecord | null>
  list(limit: number): Promise<SaleRecord[]>
  markRefunded(reference: string, at: string): Promise<void>
  refund(reference: string, at: string): Promise<void>
  update(sale: SaleRecord): Promise<void>
}

const schema = [
  'CREATE TABLE IF NOT EXISTS sales (reference TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS sales_at ON sales (at DESC)',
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

function clone(sale: SaleRecord): SaleRecord {
  return {
    ...sale,
    lines: sale.lines.map((line) => ({ ...line })),
  }
}

export function d1Sales(db: D1Database): SalesRepo {
  return {
    async create(sale) {
      await ensureSchema(db)
      const at = Date.parse(sale.at) || Date.now()
      await db
        .prepare('INSERT OR REPLACE INTO sales (reference, data, at) VALUES (?, ?, ?)')
        .bind(sale.reference, JSON.stringify(sale), at)
        .run()
    },
    async get(reference) {
      await ensureSchema(db)
      const row = await db.prepare('SELECT data FROM sales WHERE reference = ?').bind(reference).first<{ data: string }>()
      if (!row?.data) return null
      try {
        return JSON.parse(row.data) as SaleRecord
      } catch {
        return null
      }
    },
    async list(limit) {
      await ensureSchema(db)
      const cap = Math.max(1, Math.min(200, Math.floor(limit) || 50))
      const rows = await db.prepare('SELECT data FROM sales ORDER BY at DESC LIMIT ?').bind(cap).all<{ data: string }>()
      const sales: SaleRecord[] = []
      for (const row of rows.results ?? []) {
        try {
          sales.push(JSON.parse(row.data) as SaleRecord)
        } catch {
          // Skip broken rows.
        }
      }
      return sales
    },
    async markRefunded(reference, at) {
      await ensureSchema(db)
      const row = await db.prepare('SELECT data FROM sales WHERE reference = ?').bind(reference).first<{ data: string }>()
      if (!row?.data) return
      try {
        const sale = JSON.parse(row.data) as SaleRecord
        sale.refunded = true
        sale.refundedAt = at
        const placed = Date.parse(sale.at) || Date.now()
        await db
          .prepare('UPDATE sales SET data = ?, at = ? WHERE reference = ?')
          .bind(JSON.stringify(sale), placed, reference)
          .run()
      } catch {
        // Best effort.
      }
    },
    async refund(reference, at) {
      await this.markRefunded(reference, at)
    },
    async update(sale) {
      await this.create(sale)
    },
  }
}

export function createMemorySales(): SalesRepo {
  const records = new Map<string, SaleRecord>()
  return {
    async create(sale) {
      records.set(sale.reference, clone(sale))
    },
    async get(reference) {
      const record = records.get(reference)
      return record ? clone(record) : null
    },
    async list(limit) {
      const cap = Math.max(1, Math.min(200, Math.floor(limit) || 50))
      return [...records.values()]
        .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
        .slice(0, cap)
        .map(clone)
    },
    async markRefunded(reference, at) {
      const record = records.get(reference)
      if (record) {
        record.refunded = true
        record.refundedAt = at
      }
    },
    async refund(reference, at) {
      await this.markRefunded(reference, at)
    },
    async update(sale) {
      records.set(sale.reference, clone(sale))
    },
  }
}
