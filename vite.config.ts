import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

import app from './src/worker/index'
import type { Product } from './src/data/products'
import { mergeStockLines, type CatalogueRepo } from './src/worker/catalogue'
import { createMemoryPayments, type PaymentsRepo } from './src/worker/payments'
import { createMemoryOrders, type OrdersRepo } from './src/worker/orders'
import { createMemoryAbandonedBags, type AbandonedBagsRepo } from './src/worker/abandoned'
import { createMemorySales, type SalesRepo } from './src/worker/sales'

const isBun = typeof (globalThis as { Bun?: unknown }).Bun !== 'undefined'

// Local stand-in for the D1 catalogue store used on the live site. It keeps the
// same data in memory for each dev server, shared by every browser tab.
function createMemoryCatalogue(): CatalogueRepo {
  const custom: Product[] = []
  const hidden = new Set<string>()
  const stock: Record<string, number> = {}
  return {
    async read() {
      return { custom: [...custom], hidden: [...hidden], stock: { ...stock } }
    },
    async addProduct(product, quantity) {
      custom.unshift(product)
      stock[product.slug] = quantity
    },
    async addStock(slug, units) {
      stock[slug] = (stock[slug] ?? 0) + units
      return stock[slug]
    },
    async takeStock(lines) {
      const merged = mergeStockLines(lines)
      for (const line of merged) {
        if ((stock[line.slug] ?? 0) < line.quantity) throw new Error('Not enough stock.')
      }
      for (const line of merged) stock[line.slug] = (stock[line.slug] ?? 0) - line.quantity
    },
    async restoreStock(lines) {
      for (const line of mergeStockLines(lines)) {
        if (line.slug in stock) stock[line.slug] += line.quantity
      }
    },
    async removeProduct(slug, isCustom) {
      if (isCustom) {
        const index = custom.findIndex((p) => p.slug === slug)
        if (index >= 0) custom.splice(index, 1)
      } else {
        hidden.add(slug)
      }
      delete stock[slug]
    },
  }
}

// @cloudflare/vite-plugin runs the Worker in Miniflare and forwards dev requests
// through undici, which Bun's fetch ignores. Under Bun we run plain Vite instead
// and answer /api/* with the same Hono app the Worker exports, so the checkout,
// newsletter and staff sign-in still work locally. The production build always
// uses the plugin. `secrets` is the Worker's bindings for staff auth (.env here).
function localApi(secrets: () => Record<string, string | undefined>, catalogue: CatalogueRepo, payments: PaymentsRepo, orders: OrdersRepo, abandonedBags: AbandonedBagsRepo, sales: SalesRepo): Plugin {
  return {
    name: 'local-api',
    configureServer(server) {
      server.middlewares.use((req: any, res: any, next: any) => {
        if (!req.url?.startsWith('/api/')) return next()
        const chunks: Uint8Array[] = []
        req.on('data', (chunk: Uint8Array) => chunks.push(chunk))
        req.on('end', async () => {
          const size = chunks.reduce((total, chunk) => total + chunk.length, 0)
          const body = new Uint8Array(size)
          let offset = 0
          for (const chunk of chunks) {
            body.set(chunk, offset)
            offset += chunk.length
          }
          const hasBody = !['GET', 'HEAD'].includes((req.method ?? 'GET').toUpperCase())
          // Keep the browser's own host (port included) so the server-side
          // same-origin check on the staff routes compares like with like.
          const host = typeof req.headers.host === 'string' ? req.headers.host : '127.0.0.1'
          const request = new Request(new URL(req.url, `http://${host}`), {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body: hasBody ? body : undefined,
          })
          const response = await app.request(request, undefined, {
            ASSETS: { fetch: () => new Response('Not found', { status: 404 }) },
            ...secrets(),
            CATALOGUE: catalogue,
            PAYMENTS: payments,
            ORDERS: orders,
            ABANDONED_BAGS: abandonedBags,
            SALES: sales,
            SITE_URL: 'http://127.0.0.1:5173',
          })
          res.statusCode = response.status
          response.headers.forEach((value, key) => res.setHeader(key, value))
          res.end(new Uint8Array(await response.arrayBuffer()))
        })
      })
    },
  }
}

export default defineConfig(({ command, mode }) => {
  // The local API needs the same staff secrets the deployed Worker gets from
  // Sites → Secrets, so sign-in behaves the same way in development. They stay
  // in .env and reach the server-side Hono app only, never the browser bundle.
  const env = loadEnv(mode, process.cwd(), '')
  const secrets = () => ({
    ADMIN_PASSCODE: env.ADMIN_PASSCODE,
    CASHIER_PASSCODE: env.CASHIER_PASSCODE,
    SESSION_SECRET: env.SESSION_SECRET,
    PAYSTACK_SECRET_KEY: env.PAYSTACK_SECRET_KEY,
    ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY,
    ANTHROPIC_MODEL: env.ANTHROPIC_MODEL,
    RESEND_API_KEY: env.RESEND_API_KEY,
    STAFF_ALERT_EMAIL: env.STAFF_ALERT_EMAIL,
    SENT_API_KEY: env.SENT_API_KEY,
    STAFF_ALERT_PHONE: env.STAFF_ALERT_PHONE,
  })
  const devCatalogue = createMemoryCatalogue()
  const devPayments = createMemoryPayments()
  const devOrders = createMemoryOrders()
  const devAbandonedBags = createMemoryAbandonedBags()
  const devSales = createMemorySales()

  return {
    plugins: [react(), tailwindcss(), command === 'build' || !isBun ? cloudflare() : localApi(secrets, devCatalogue, devPayments, devOrders, devAbandonedBags, devSales)],
    server: { port: 5173, strictPort: false, host: '127.0.0.1' },
  }
})
