import { expect, test } from 'bun:test'

import { completeTillSale, refundTillSale, type TillSaleLike } from '../src/app/lib/till'

function stockStore(initial: Record<string, number>, failingRestore?: string) {
  const stock = { ...initial }
  let takeCalls = 0
  let restoreCalls = 0
  return {
    stock,
    get takeCalls() {
      return takeCalls
    },
    get restoreCalls() {
      return restoreCalls
    },
    async takeStock(lines: { slug: string; quantity: number }[]) {
      takeCalls += 1
      const totals = new Map<string, number>()
      for (const line of lines) totals.set(line.slug, (totals.get(line.slug) ?? 0) + line.quantity)
      for (const [slug, quantity] of totals) {
        if ((stock[slug] ?? 0) < quantity) return { error: `Not enough stock for ${slug}.` }
      }
      for (const [slug, quantity] of totals) stock[slug] = (stock[slug] ?? 0) - quantity
      return {}
    },
    async restoreStock(lines: { slug: string; quantity: number }[]) {
      restoreCalls += 1
      const totals = new Map<string, number>()
      for (const line of lines) totals.set(line.slug, (totals.get(line.slug) ?? 0) + line.quantity)
      if (failingRestore && totals.has(failingRestore)) return { error: 'Stock is not available.' }
      for (const [slug, quantity] of totals) stock[slug] = (stock[slug] ?? 0) + quantity
      return {}
    },
  }
}

function sale(overrides: Partial<TillSaleLike> = {}): TillSaleLike {
  return {
    reference: 'TILL-TEST',
    lines: [
      { slug: 'a', quantity: 2 },
      { slug: 'b', quantity: 1 },
    ],
    ...overrides,
  }
}

test('a complete till sale takes all stock in one call and records the sale', async () => {
  const store = stockStore({ a: 5, b: 4 })
  const recorded: TillSaleLike[] = []
  const result = await completeTillSale(sale(), { takeStock: store.takeStock, recordSale: (entry) => recorded.push(entry) })
  expect(result.error).toBeUndefined()
  expect(recorded.length).toBe(1)
  expect(recorded[0].reference).toBe('TILL-TEST')
  expect(store.stock).toEqual({ a: 3, b: 3 })
  expect(store.takeCalls).toBe(1)
  expect(store.restoreCalls).toBe(0)
})

test('a failed till sale leaves every line unchanged and records nothing', async () => {
  const store = stockStore({ a: 5, b: 0 })
  const recorded: TillSaleLike[] = []
  const result = await completeTillSale(sale(), { takeStock: store.takeStock, recordSale: (entry) => recorded.push(entry) })
  expect(result.error).toBe('Not enough stock for b.')
  expect(recorded.length).toBe(0)
  expect(store.stock).toEqual({ a: 5, b: 0 })
  expect(store.takeCalls).toBe(1)
  expect(store.restoreCalls).toBe(0)
})

test('a till refund restores all stock in one call and marks the sale refunded once', async () => {
  const store = stockStore({ a: 3, b: 4 })
  const marked: string[] = []
  const refunded = await refundTillSale(sale(), { restoreStock: store.restoreStock, markRefunded: (reference) => marked.push(reference) })
  expect(refunded.error).toBeUndefined()
  expect(store.stock).toEqual({ a: 5, b: 5 })
  expect(marked).toEqual(['TILL-TEST'])
  expect(store.restoreCalls).toBe(1)

  const again = await refundTillSale(sale({ refunded: true }), { restoreStock: store.restoreStock, markRefunded: (reference) => marked.push(reference) })
  expect(again.error).toBeUndefined()
  expect(store.stock).toEqual({ a: 5, b: 5 })
  expect(marked).toEqual(['TILL-TEST'])
  expect(store.restoreCalls).toBe(1)
})

test('a till refund that cannot put stock back leaves the sale as it was', async () => {
  const store = stockStore({ a: 3, b: 4 }, 'b')
  const marked: string[] = []
  const result = await refundTillSale(sale(), { restoreStock: store.restoreStock, markRefunded: (reference) => marked.push(reference) })
  expect(result.error).toBe('Stock is not available.')
  expect(marked.length).toBe(0)
  expect(store.stock).toEqual({ a: 3, b: 4 })
})
