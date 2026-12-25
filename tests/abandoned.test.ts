import { expect, test } from 'bun:test'
import app from '../src/worker/index'
import worker from '../src/worker/index'
import { createMemoryAbandonedBags } from '../src/worker/abandoned'

async function readJson<T = any>(response: Response): Promise<T> {
  return (await response.json()) as T
}

function bagBody(overrides: Record<string, unknown> = {}) {
  return {
    email: 'sam@example.com',
    phone: '+2348000000000',
    items: [{ slug: 'cloud-nap-dog-bed', quantity: 1, name: 'Cloud Nap Dog Bed', price: 89000 }],
    ...overrides,
  }
}

test('saving an abandoned bag returns a token and a restore URL', async () => {
  const bags = createMemoryAbandonedBags()
  const env = { ABANDONED_BAGS: bags } as any
  const response = await app.request('https://example.test/api/bags/abandoned', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bagBody()),
  }, env)
  expect(response.status).toBe(201)
  const body = await readJson(response)
  expect(body.ok).toBe(true)
  expect(body.token).toBeString()
  expect(body.restoreUrl).toBe(`https://example.test/?bag=${body.token}`)
})

test('saving an abandoned bag validates the body', async () => {
  const bags = createMemoryAbandonedBags()
  const env = { ABANDONED_BAGS: bags } as any
  const post = (body: unknown) =>
    app.request('https://example.test/api/bags/abandoned', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }, env)

  expect((await post('not json')).status).toBe(400)
  expect((await post({})).status).toBe(400)
  expect((await post({ email: 'bad', items: [{ slug: 'x', quantity: 1 }] })).status).toBe(400)
  expect((await post({ email: 'sam@example.com', items: [] })).status).toBe(400)
  expect((await post({ email: 'sam@example.com', items: [{ slug: '', quantity: 1 }] })).status).toBe(400)
  expect((await post({ email: 'sam@example.com', items: [{ slug: 'x', quantity: 0 }] })).status).toBe(400)
  expect((await post({ email: 'sam@example.com', items: [{ slug: 'x', quantity: 1.5 }] })).status).toBe(400)
})

test('saving an abandoned bag needs a bag store', async () => {
  const response = await app.request('https://example.test/api/bags/abandoned', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bagBody()),
  }, {} as any)
  expect(response.status).toBe(503)
})

test('a saved bag can be read back by its token', async () => {
  const bags = createMemoryAbandonedBags()
  const env = { ABANDONED_BAGS: bags } as any
  const saved = await readJson(await app.request('https://example.test/api/bags/abandoned', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bagBody()),
  }, env))

  const response = await app.request(`https://example.test/api/bags/abandoned/${saved.token}`, undefined, env)
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('no-store')
  const body = await readJson(response)
  expect(body.ok).toBe(true)
  expect(body.email).toBe('sam@example.com')
  expect(body.items).toHaveLength(1)
  expect(body.items[0].slug).toBe('cloud-nap-dog-bed')
})

test('reading an unknown or missing bag fails cleanly', async () => {
  const bags = createMemoryAbandonedBags()
  const env = { ABANDONED_BAGS: bags } as any
  const missing = await app.request('https://example.test/api/bags/abandoned/nope', undefined, env)
  expect(missing.status).toBe(404)
  const noStore = await app.request('https://example.test/api/bags/abandoned/nope', undefined, {} as any)
  expect(noStore.status).toBe(503)
})

test('a saved bag can be cleared', async () => {
  const bags = createMemoryAbandonedBags()
  const env = { ABANDONED_BAGS: bags } as any
  const saved = await readJson(await app.request('https://example.test/api/bags/abandoned', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bagBody()),
  }, env))

  const cleared = await app.request(`https://example.test/api/bags/abandoned/${saved.token}`, { method: 'DELETE' }, env)
  expect(cleared.status).toBe(200)
  expect((await readJson(cleared)).ok).toBe(true)

  const after = await app.request(`https://example.test/api/bags/abandoned/${saved.token}`, undefined, env)
  expect(after.status).toBe(404)
})

test('clearing a bag needs a bag store', async () => {
  const response = await app.request('https://example.test/api/bags/abandoned/tok', { method: 'DELETE' }, {} as any)
  expect(response.status).toBe(503)
})

test('the nudge only handles bags older than one hour', async () => {
  const bags = createMemoryAbandonedBags()
  const oldBag = {
    token: 'old-token',
    email: 'sam@example.com',
    phone: '',
    items: [{ slug: 'cloud-nap-dog-bed', quantity: 1 }],
    createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  }
  const freshBag = {
    token: 'fresh-token',
    email: 'sam@example.com',
    phone: '',
    items: [{ slug: 'cloud-nap-dog-bed', quantity: 1 }],
    createdAt: new Date().toISOString(),
  }
  await bags.create(oldBag as any)
  await bags.create(freshBag as any)

  const cutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const due = await bags.listUnnotified(cutoff)
  expect(due.map((bag) => bag.token)).toEqual(['old-token'])
})

test('the scheduled nudge notifies due bags and marks them notified', async () => {
  const originalFetch = globalThis.fetch
  const calls: string[] = []
  globalThis.fetch = (async (input: any) => {
    calls.push(String(input))
    return new Response('{}', { status: 200 })
  }) as unknown as typeof fetch
  try {
    const bags = createMemoryAbandonedBags()
    const oldBag = {
      token: 'old-token',
      email: 'sam@example.com',
      phone: '',
      items: [{ slug: 'cloud-nap-dog-bed', quantity: 1, name: 'Cloud Nap Dog Bed' }],
      createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    }
    const freshBag = {
      token: 'fresh-token',
      email: 'sam@example.com',
      phone: '',
      items: [{ slug: 'cloud-nap-dog-bed', quantity: 1 }],
      createdAt: new Date().toISOString(),
    }
    await bags.create(oldBag as any)
    await bags.create(freshBag as any)

    const env = { ABANDONED_BAGS: bags, RESEND_API_KEY: 'rk', SITE_URL: 'https://example.test' } as any
    let captured: Promise<void> | undefined
    const ctx = { waitUntil: (promise: Promise<void>) => { captured = promise } }
    await worker.scheduled({} as any, env, ctx as any)
    await captured

    expect(calls).toHaveLength(1)
    const old = await bags.get('old-token')
    const fresh = await bags.get('fresh-token')
    expect(old?.notifiedAt).toBeTruthy()
    expect(fresh?.notifiedAt).toBeUndefined()
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('the scheduled nudge is a no-op without a bag store', async () => {
  let captured: Promise<void> | undefined
  const ctx = { waitUntil: (promise: Promise<void>) => { captured = promise } }
  await worker.scheduled({} as any, {} as any, ctx as any)
  if (captured) await captured
})