import { categories, departments, products as baseProducts, sellers, type Category, type Department, type Product } from '../data/products'

// The live catalogue: products added by staff, products removed from the shelf
// and stock counts. The Worker keeps them in D1 so every visitor and device sees
// the same shelf. Locally, vite.config.ts injects an in-memory store instead.

export interface CatalogueData {
  custom: Product[]
  hidden: string[]
  stock: Record<string, number>
}

export interface StockLine {
  slug: string
  quantity: number
}

export interface CatalogueRepo {
  read(): Promise<CatalogueData>
  addProduct(product: Product, stock: number): Promise<void>
  addStock(slug: string, units: number): Promise<number>
  takeStock(lines: StockLine[]): Promise<void>
  restoreStock(lines: StockLine[]): Promise<void>
  removeProduct(slug: string, isCustom: boolean): Promise<void>
}

/** Adds up repeated lines for the same product before a stock change. */
export function mergeStockLines(lines: StockLine[]): StockLine[] {
  const totals = new Map<string, number>()
  for (const line of lines) totals.set(line.slug, (totals.get(line.slug) ?? 0) + line.quantity)
  return [...totals].map(([slug, quantity]) => ({ slug, quantity }))
}

const schema = [
  'CREATE TABLE IF NOT EXISTS custom_products (slug TEXT PRIMARY KEY, data TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS hidden_products (slug TEXT PRIMARY KEY)',
  'CREATE TABLE IF NOT EXISTS stock (slug TEXT PRIMARY KEY, quantity INTEGER NOT NULL DEFAULT 0)',
]

// One statement takes every line or none. The ready check is computed before any
// row changes, so a short line stops the whole update. Slugs are merged first,
// so each stock row matches at most one request line.
const takeStockSql = `WITH req(slug, quantity) AS MATERIALIZED (
  SELECT json_extract(value, '$.slug'), CAST(json_extract(value, '$.quantity') AS INTEGER)
  FROM json_each(?)
),
ready(ok) AS MATERIALIZED (
  SELECT CASE WHEN (SELECT COUNT(*) FROM req) = (
    SELECT COUNT(*) FROM req JOIN stock ON stock.slug = req.slug WHERE stock.quantity >= req.quantity
  ) THEN 1 ELSE 0 END
)
UPDATE stock
SET quantity = stock.quantity - (SELECT req.quantity FROM req WHERE req.slug = stock.slug)
WHERE (SELECT ok FROM ready) = 1 AND stock.slug IN (SELECT slug FROM req)`

// One statement puts every line back. Only rows already in stock change, so a
// product removed from the shelf does not get a new stock row.
const restoreStockSql = `WITH req(slug, quantity) AS MATERIALIZED (
  SELECT json_extract(value, '$.slug'), CAST(json_extract(value, '$.quantity') AS INTEGER)
  FROM json_each(?)
)
UPDATE stock
SET quantity = quantity + (SELECT req.quantity FROM req WHERE req.slug = stock.slug)
WHERE slug IN (SELECT slug FROM req)`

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

export function d1Repo(db: D1Database): CatalogueRepo {
  return {
    async read() {
      await ensureSchema(db)
      const [customRows, hiddenRows, stockRows] = await Promise.all([
        db.prepare('SELECT data FROM custom_products ORDER BY rowid DESC').all<{ data: string }>(),
        db.prepare('SELECT slug FROM hidden_products').all<{ slug: string }>(),
        db.prepare('SELECT slug, quantity FROM stock').all<{ slug: string; quantity: number }>(),
      ])
      const custom: Product[] = []
      for (const row of customRows.results ?? []) {
        try {
          custom.push(JSON.parse(row.data) as Product)
        } catch {
          // A broken row is skipped instead of taking the shop down.
        }
      }
      const hidden = (hiddenRows.results ?? []).map((row) => row.slug)
      const stock: Record<string, number> = {}
      for (const row of stockRows.results ?? []) stock[row.slug] = Math.max(0, Math.floor(Number(row.quantity) || 0))
      return { custom, hidden, stock }
    },

    async addProduct(product, quantity) {
      await ensureSchema(db)
      await db.batch([
        db.prepare('INSERT INTO custom_products (slug, data) VALUES (?, ?)').bind(product.slug, JSON.stringify(product)),
        db
          .prepare('INSERT INTO stock (slug, quantity) VALUES (?, ?) ON CONFLICT(slug) DO UPDATE SET quantity = excluded.quantity')
          .bind(product.slug, quantity),
      ])
    },

    async addStock(slug, units) {
      await ensureSchema(db)
      await db
        .prepare('INSERT INTO stock (slug, quantity) VALUES (?, ?) ON CONFLICT(slug) DO UPDATE SET quantity = quantity + excluded.quantity')
        .bind(slug, units)
        .run()
      const row = await db.prepare('SELECT quantity FROM stock WHERE slug = ?').bind(slug).first<{ quantity: number }>()
      return Math.max(0, Math.floor(Number(row?.quantity) || 0))
    },

    async takeStock(lines) {
      await ensureSchema(db)
      const merged = mergeStockLines(lines)
      if (!merged.length) return
      const result = await db.prepare(takeStockSql).bind(JSON.stringify(merged)).run()
      if (Number(result.meta?.changes ?? 0) !== merged.length) {
        throw new Error('Not enough stock.')
      }
    },

    async restoreStock(lines) {
      await ensureSchema(db)
      const merged = mergeStockLines(lines)
      if (!merged.length) return
      await db.prepare(restoreStockSql).bind(JSON.stringify(merged)).run()
    },

    async removeProduct(slug, isCustom) {
      await ensureSchema(db)
      const statements = [db.prepare('DELETE FROM stock WHERE slug = ?').bind(slug)]
      if (isCustom) {
        statements.push(db.prepare('DELETE FROM custom_products WHERE slug = ?').bind(slug))
      } else {
        statements.push(db.prepare('INSERT OR IGNORE INTO hidden_products (slug) VALUES (?)').bind(slug))
      }
      await db.batch(statements)
    },
  }
}

const categoryImages: Record<Category, string> = {
  dogs: '/images/dog-food-bag.jpg',
  cats: '/images/cat-food-bag.jpg',
  'small-pets': '/images/small-pet-nuggets.jpg',
  birds: '/images/budgie-seed-box.jpg',
  aquatics: '/images/fish-food.jpg',
}

function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/** Checks a new product from the admin desk or till and builds the shelf entry. */
export function buildProduct(body: Record<string, unknown>, existing: Product[]): { product?: Product; stock?: number; error?: string } {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (name.length < 2 || name.length > 80) return { error: 'Add a product name.' }

  const price = typeof body.price === 'number' ? body.price : Number(body.price)
  if (!Number.isFinite(price) || price <= 0 || price > 100_000_000) return { error: 'Add a price in Naira above zero.' }

  const category = typeof body.category === 'string' && categories.some((c) => c.key === body.category) ? (body.category as Category) : null
  if (!category) return { error: 'Choose a category.' }

  const department =
    typeof body.department === 'string' && departments.some((d) => d.key === body.department) ? (body.department as Department) : null
  if (!department) return { error: 'Choose a shelf.' }

  const seller = typeof body.seller === 'string' && sellers.some((s) => s.slug === body.seller) ? body.seller : null
  if (!seller) return { error: 'Choose a shop or brand.' }

  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
  const short = text(body.short, 90) || name
  const description = text(body.description, 600) || short
  const imageInput = text(body.image, 500)
  if (imageInput && !/^(\/(?!\/)|https?:\/\/)/i.test(imageInput)) return { error: 'Check the image link.' }

  const stockInput = body.stock === undefined || body.stock === '' ? 0 : Number(body.stock)
  if (!Number.isFinite(stockInput) || stockInput < 0) return { error: 'Enter a stock count of zero or more.' }
  const stock = Math.min(1_000_000, Math.floor(stockInput))

  const taken = new Set([...baseProducts.map((p) => p.slug), ...existing.map((p) => p.slug)])
  const root = slugify(name) || `product-${Date.now().toString(36)}`
  let slug = root
  let n = 2
  while (taken.has(slug)) slug = `${root}-${n++}`

  const product: Product = {
    slug,
    name,
    price: Math.round(price * 100) / 100,
    category,
    department,
    seller,
    image: imageInput || categoryImages[category],
    short,
    description,
    details: [short],
    materials: 'Added by the shop.',
  }
  return { product, stock }
}
