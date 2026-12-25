import { expect, test } from 'bun:test'
import app from '../src/worker/index'
import { createMemorySales } from '../src/worker/sales'

async function readJson<T = any>(response: Response): Promise<T> {
  return (await response.json()) as T
}

const env = {
  ADMIN_PASSCODE: 'admin-secret',
  CASHIER_PASSCODE: 'cashier-secret',
  SESSION_SECRET: 'test-secret',
} as any

async function login(passcode = 'cashier-secret') {
  const response = await app.request('https://example.test/api/staff/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  }, env)
  return response.headers.get('set-cookie')?.split(';')[0] ?? ''
}

test('sales endpoints need a signed-in staff member', async () => {
  const sales = createMemorySales()
  const targetEnv = { ...env, SALES: sales } as any
  expect((await app.request('https://example.test/api/sales', undefined, targetEnv)).status).toBe(401)
  const post = await app.request('https://example.test/api/sales', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference: 'TILL-1', lines: [{ slug: 'a', name: 'A', price: 10, quantity: 1 }], total: 10, payment: 'cash' }),
  }, targetEnv)
  expect(post.status).toBe(401)
})

test('a till sale can be saved and read back across devices', async () => {
  const sales = createMemorySales()
  const targetEnv = { ...env, SALES: sales } as any
  const cookie = await login()
  const sale = { reference: 'TILL-1', at: new Date().toISOString(), lines: [{ slug: 'a', name: 'A', price: 10, quantity: 2 }], total: 20, payment: 'cash', cashier: 'Tunde', cashierEmail: 'cashier@icepawshub.com' }
  const saved = await app.request('https://example.test/api/sales', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify(sale),
  }, targetEnv)
  expect(saved.status).toBe(201)
  expect((await readJson(saved)).reference).toBe('TILL-1')

  const list = await app.request('https://example.test/api/sales', { headers: { cookie } }, targetEnv)
  expect(list.status).toBe(200)
  const body = await readJson(list)
  expect(body.sales).toHaveLength(1)
  expect(body.sales[0].reference).toBe('TILL-1')
  expect(body.sales[0].total).toBe(20)

  const one = await app.request('https://example.test/api/sales/TILL-1', { headers: { cookie } }, targetEnv)
  expect(one.status).toBe(200)
  expect((await readJson(one)).reference).toBe('TILL-1')
})

test('a till sale can be refunded on the server', async () => {
  const sales = createMemorySales()
  const targetEnv = { ...env, SALES: sales } as any
  const cookie = await login()
  const sale = { reference: 'TILL-2', at: new Date().toISOString(), lines: [{ slug: 'a', name: 'A', price: 10, quantity: 1 }], total: 10, payment: 'cash', cashier: 'Tunde', cashierEmail: 'cashier@icepawshub.com' }
  await app.request('https://example.test/api/sales', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify(sale),
  }, targetEnv)

  const refunded = await app.request('https://example.test/api/sales/TILL-2/refund', {
    method: 'POST',
    headers: { cookie },
  }, targetEnv)
  expect(refunded.status).toBe(200)

  const one = await readJson(await app.request('https://example.test/api/sales/TILL-2', { headers: { cookie } }, targetEnv))
  expect(one.refunded).toBe(true)
})

test('saving a sale validates the body', async () => {
  const sales = createMemorySales()
  const targetEnv = { ...env, SALES: sales } as any
  const cookie = await login()
  const post = (body: unknown) =>
    app.request('https://example.test/api/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }, targetEnv)

  expect((await post('not json')).status).toBe(400)
  expect((await post({})).status).toBe(400)
  expect((await post({ reference: 'X', lines: [], total: 0, payment: 'cash' })).status).toBe(400)
  expect((await post({ reference: 'X', lines: [{ slug: 'a', quantity: 1, price: 10 }], total: 10, payment: 'nope' })).status).toBe(400)
})