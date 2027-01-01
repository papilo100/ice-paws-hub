// Online orders placed on the storefront. They are stored in D1 so the admin desk
// and the till can read them from any device. Local dev and tests use the
// in-memory store below.

import type { OrderStatus, OrderSummary } from '../data/orders'

/** Looks up an order by reference and checks the email matches. Returns null when not found or the email is wrong. */
export async function findOrder(orders: OrdersRepo, reference: string, email: string): Promise<OrderSummary | null> {
  const order = await orders.get(reference)
  if (!order || order.email.trim().toLowerCase() !== email.trim().toLowerCase()) return null
  return order
}

export interface OrdersRepo {
  create(order: OrderSummary): Promise<void>
  get(reference: string): Promise<OrderSummary | null>
  list(limit: number): Promise<OrderSummary[]>
  updateStatus(reference: string, status: OrderStatus): Promise<OrderSummary | null>
  updateRider(reference: string, rider: { name: string; phone: string; trackingUrl: string }): Promise<OrderSummary | null>
}

const schema = [
  'CREATE TABLE IF NOT EXISTS orders (reference TEXT PRIMARY KEY, data TEXT NOT NULL, placed_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS orders_placed_at ON orders (placed_at DESC)',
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


export function d1Orders(db: D1Database): OrdersRepo {
  return {
    async create(order) {
      await ensureSchema(db)
      const placed = Date.parse(order.placedAt) || Date.now()
      await db
        .prepare('INSERT OR REPLACE INTO orders (reference, data, placed_at) VALUES (?, ?, ?)')
        .bind(order.reference, JSON.stringify(order), placed)
        .run()
    },

    async get(reference) {
      await ensureSchema(db)
      const row = await db.prepare('SELECT data FROM orders WHERE reference = ?').bind(reference).first<{ data: string }>()
      if (!row?.data) return null
      try {
        return JSON.parse(row.data) as OrderSummary
      } catch {
        return null
      }
    },

    async list(limit) {
      await ensureSchema(db)
      const cap = Math.max(1, Math.min(200, Math.floor(limit) || 50))
      const rows = await db.prepare('SELECT data FROM orders ORDER BY placed_at DESC LIMIT ?').bind(cap).all<{ data: string }>()
      const orders: OrderSummary[] = []
      for (const row of rows.results ?? []) {
        try {
          orders.push(JSON.parse(row.data) as OrderSummary)
        } catch {
          // A broken row is skipped instead of taking the shop down.
        }
      }
      return orders
    },
    async updateStatus(reference, status) {
      await ensureSchema(db)
      const row = await db.prepare('SELECT data FROM orders WHERE reference = ?').bind(reference).first<{ data: string }>()
      if (!row?.data) return null
      let order: OrderSummary
      try {
        order = JSON.parse(row.data) as OrderSummary
      } catch {
        return null
      }
      order.status = status
      order.statusUpdatedAt = new Date().toISOString()
      await db.prepare('UPDATE orders SET data = ? WHERE reference = ?').bind(JSON.stringify(order), reference).run()
      return order
    },
    async updateRider(reference, rider) {
      await ensureSchema(db)
      const row = await db.prepare('SELECT data FROM orders WHERE reference = ?').bind(reference).first<{ data: string }>()
      if (!row?.data) return null
      let order: OrderSummary
      try {
        order = JSON.parse(row.data) as OrderSummary
      } catch {
        return null
      }
      order.rider = rider
      await db.prepare('UPDATE orders SET data = ? WHERE reference = ?').bind(JSON.stringify(order), reference).run()
      return order
    },
  }
}

/** Shared in-memory store for local dev and tests. */
export function createMemoryOrders(): OrdersRepo {
  const records = new Map<string, OrderSummary>()
  return {
    async create(order) {
      records.set(order.reference, { ...order })
    },
    async get(reference) {
      const record = records.get(reference)
      return record ? { ...record, items: record.items.map((item) => ({ ...item, product: { ...item.product } })) } : null
    },
    async list(limit) {
      const cap = Math.max(1, Math.min(200, Math.floor(limit) || 50))
      return [...records.values()]
        .sort((a, b) => (b.placedAt ?? '').localeCompare(a.placedAt ?? ''))
        .slice(0, cap)
        .map((order) => ({ ...order, items: order.items.map((item) => ({ ...item, product: { ...item.product } })) }))
    },
    async updateStatus(reference, status) {
      const record = records.get(reference)
      if (!record) return null
      record.status = status
      record.statusUpdatedAt = new Date().toISOString()
      records.set(reference, { ...record })
      return { ...record, items: record.items.map((item) => ({ ...item, product: { ...item.product } })) }
    },
    async updateRider(reference, rider) {
      const record = records.get(reference)
      if (!record) return null
      record.rider = { ...rider }
      records.set(reference, { ...record })
      return { ...record, items: record.items.map((item) => ({ ...item, product: { ...item.product } })) }
    },
  }
}
