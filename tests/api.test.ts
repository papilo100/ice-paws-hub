import { expect, test } from 'bun:test'
import app from '../src/worker/index'
import { createMemoryPayments } from '../src/worker/payments'
import { createMemoryOrders } from '../src/worker/orders'

const routes = ['/api/orders', '/api/newsletter']

const destination = {
  name: 'Sam Reed',
  address: '14 Allen Avenue',
  city: 'Ikeja',
  region: 'Ikeja LGA',
  postcode: '',
  state: 'Lagos',
  phone: '',
}

function order(overrides: Record<string, unknown> = {}) {
  return {
    email: 'sam@example.com',
    items: [{ id: 'cloud-nap-dog-bed', quantity: 1 }],
    shipping: destination,
    method: 'standard',
    ...overrides,
  }
}

function post(body: unknown) {
  return app.request('https://example.test/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

// Hono types response.json() as unknown; the tests read fields from the body.
async function readJson<T = any>(response: Response): Promise<T> {
  return (await response.json()) as T
}

function stockCatalogue(initial: Record<string, number>, hidden: string[] = []) {
  const stock = { ...initial }
  const counts = { take: 0, restore: 0 }
  const catalogue = {
    async read() {
      return { custom: [], hidden, stock: { ...stock } }
    },
    async addProduct() {},
    async addStock(slug: string, units: number) {
      stock[slug] = (stock[slug] ?? 0) + units
      return stock[slug]
    },
    async takeStock(lines: { slug: string; quantity: number }[]) {
      counts.take += 1
      const totals = new Map<string, number>()
      for (const line of lines) totals.set(line.slug, (totals.get(line.slug) ?? 0) + line.quantity)
      for (const [slug, quantity] of totals) {
        if ((stock[slug] ?? 0) < quantity) throw new Error('Not enough stock.')
      }
      for (const [slug, quantity] of totals) stock[slug] = (stock[slug] ?? 0) - quantity
    },
    async restoreStock(lines: { slug: string; quantity: number }[]) {
      counts.restore += 1
      for (const line of lines) {
        if (line.slug in stock) stock[line.slug] += line.quantity
      }
    },
    async removeProduct() {},
  }
  return { stock, counts, catalogue }
}

test('malformed public form input is rejected with JSON rather than a server error', async () => {
  for (const route of routes) {
    for (const body of ['null', '[]', '{}', '{', '{"email": {}}']) {
      const response = await app.request(`https://example.test${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      })
      expect(response.status).toBeGreaterThanOrEqual(400)
      expect(response.status).toBeLessThan(500)
      expect((await readJson(response)).error).toBeString()
    }
  }
})

test('oversized requests and unknown API routes never fall through to HTML', async () => {
  const oversized = await app.request(`https://example.test${routes[0]}`, {
    method: 'POST',
    body: 'x'.repeat(20_000),
  })
  expect(oversized.status).toBe(413)
  const missing = await app.request('https://example.test/api/missing')
  expect(missing.status).toBe(404)
  expect((await readJson(missing)).error).toBeString()
})

test('a complete order returns a reference, tracking and free standard shipping over the threshold', async () => {
  const response = await post(order())
  expect(response.status).toBe(200)
  const body = await readJson(response)
  expect(body.reference).toStartWith('PP-')
  expect(body.tracking).toBeString()
  expect(body.carrier).toBe('Ice Paw’s Hub Courier')
  expect(Date.parse(body.eta)).toBeGreaterThan(Date.now())
  expect(body.subtotal).toBe(89000)
  expect(body.shipping).toBe(0)
  expect(body.total).toBe(89000)
})

test('brand-store products are priced from the catalogue and pay standard shipping under the threshold', async () => {
  const response = await post(order({ items: [{ id: 'kong-classic', quantity: 2 }] }))
  const body = await readJson(response)
  expect(response.status).toBe(200)
  expect(body.subtotal).toBe(33900)
  expect(body.shipping).toBe(6950)
  expect(body.total).toBe(40850)
})

test('express delivery is priced on the server and the total follows the catalogue', async () => {
  const response = await post(order({ method: 'express', items: [{ id: 'tropical-flake-food', quantity: 2 }] }))
  const body = await readJson(response)
  expect(body.subtotal).toBe(24000)
  expect(body.shipping).toBe(14950)
  expect(body.total).toBe(38950)
})

test('standard delivery is free at exactly the threshold and express never is', async () => {
  const items = [
    { id: 'clumping-litter', quantity: 1 },
    { id: 'timothy-hay', quantity: 1 },
    { id: 'feather-wand-trio', quantity: 1 },
    { id: 'tropical-flake-food', quantity: 1 },
  ]
  const standard = await readJson(await post(order({ items })))
  expect(standard.subtotal).toBe(75000)
  expect(standard.shipping).toBe(0)
  expect(standard.total).toBe(75000)

  const express = await readJson(await post(order({ items, method: 'express' })))
  expect(express.shipping).toBe(14950)
  expect(express.total).toBe(89950)
})

test('orders need a real product, a destination and a delivery speed', async () => {
  expect((await post(order({ items: [{ id: 'not-a-product', quantity: 1 }] }))).status).toBe(400)
  expect((await post(order({ items: [] }))).status).toBe(400)
  expect((await post(order({ shipping: { ...destination, postcode: 'x' } }))).status).toBe(400)
  expect((await post(order({ shipping: { ...destination, state: 'Atlantis' } }))).status).toBe(400)
  expect((await post(order({ shipping: { ...destination, state: '' } }))).status).toBe(400)
  expect((await post(order({ shipping: undefined }))).status).toBe(400)
  expect((await post(order({ method: 'drone' }))).status).toBe(400)
})

test('collecting an order is free and needs a real pickup point', async () => {
  const response = await post(order({ fulfilment: 'pickup', pickup: 'ikeja', shipping: { name: 'Sam Reed' } }))
  const body = await readJson(response)
  expect(response.status).toBe(200)
  expect(body.fulfilment).toBe('pickup')
  expect(body.shipping).toBe(0)
  expect(body.total).toBe(89000)
  expect(body.pickup).toEqual({ name: 'Ice Paw’s Hub Ikeja', address: '14 Allen Avenue, Ikeja, Lagos' })

  expect((await post(order({ fulfilment: 'pickup' }))).status).toBe(400)
  expect((await post(order({ fulfilment: 'pickup', pickup: 'mars' }))).status).toBe(400)
  expect((await post(order({ fulfilment: 'pickup', pickup: 'ikeja', shipping: {} }))).status).toBe(400)
  expect((await post(order({ fulfilment: 'pickup', pickup: 'lekki', shipping: { name: 'Sam Reed' } }))).status).toBe(400)
  expect((await post(order({ fulfilment: 'drone' }))).status).toBe(400)
})

test('the payment method is validated and older clients still get an order', async () => {
  expect((await readJson(await post(order({ payment: 'transfer' })))).payment).toBe('transfer')
  expect((await post(order({ payment: 'cheque' }))).status).toBe(400)

  const legacy = await readJson(await post(order({ fulfilment: undefined, payment: undefined })))
  expect(legacy.fulfilment).toBe('delivery')
  expect(legacy.payment).toBe('transfer')
  expect(legacy.shipping).toBe(0)

  // Online payment stays off until the Paystack key is set on the server.
  const offline = await post(order({ payment: 'card' }))
  expect(offline.status).toBe(503)
  expect((await readJson(offline)).error).toBeString()
})

test('online payment starts a Paystack checkout in Naira and is confirmed only by the server', async () => {
  const payments = createMemoryPayments()
  const env = { PAYSTACK_SECRET_KEY: 'sk_test_example', PAYMENTS: payments } as any
  const calls: { url: string; init?: RequestInit }[] = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.url
    calls.push({ url, init })
    if (url === 'https://api.paystack.co/transaction/initialize') {
      return Response.json({ status: true, data: { authorization_url: 'https://checkout.paystack.com/abc123' } })
    }
    if (url.startsWith('https://api.paystack.co/transaction/verify/')) {
      return Response.json({ status: true, data: { status: 'success', amount: 8900000, currency: 'NGN' } })
    }
    return new Response('not found', { status: 404 })
  }) as typeof fetch

  const place = (body: unknown) =>
    app.request('https://example.test/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, env)

  try {
    const config = await app.request('https://example.test/api/payments/config', undefined, env)
    expect((await readJson(config)).online).toBe(true)

    const response = await place(order({ payment: 'card' }))
    expect(response.status).toBe(200)
    const body = await readJson(response)
    expect(body.payment).toBe('card')
    expect(body.total).toBe(89000)
    expect(body.authorizationUrl).toBe('https://checkout.paystack.com/abc123')
    expect(body.reference).toStartWith('PP-')

    expect(calls.length).toBe(1)
    expect(calls[0].url).toBe('https://api.paystack.co/transaction/initialize')
    const sent = JSON.parse(String(calls[0].init?.body))
    expect(sent).toMatchObject({
      email: 'sam@example.com',
      amount: 8900000,
      currency: 'NGN',
      reference: body.reference,
      callback_url: `https://example.test/order/${body.reference}`,
    })
    expect((calls[0].init?.headers as Record<string, string>).authorization).toBe('Bearer sk_test_example')
    expect((await payments.get(body.reference))?.status).toBe('pending')

    // The server asks Paystack and marks the order paid when the amount matches.
    const checked = await app.request(`https://example.test/api/payments/verify?reference=${body.reference}`, undefined, env)
    expect((await readJson(checked)).status).toBe('paid')
    expect((await payments.get(body.reference))?.status).toBe('paid')
    // A paid order is answered from the store, without calling Paystack again.
    const again = await app.request(`https://example.test/api/payments/verify?reference=${body.reference}`, undefined, env)
    expect((await readJson(again)).status).toBe('paid')
    expect(calls.length).toBe(2)

    // A second order is confirmed by the signed Paystack webhook.
    const second = await readJson(await place(order({ payment: 'card' })))
    const raw = JSON.stringify({ event: 'charge.success', data: { reference: second.reference, amount: 8900000, currency: 'NGN', status: 'success' } })
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('sk_test_example'), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign'])
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)))
    const signature = Array.from(mac, (byte) => byte.toString(16).padStart(2, '0')).join('')
    const send = (sig: string) =>
      app.request(
        'https://example.test/api/payments/webhook',
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-paystack-signature': sig }, body: raw },
        env,
      )
    expect((await send('bad-signature')).status).toBe(401)
    expect((await payments.get(second.reference))?.status).toBe('pending')
    expect((await send(signature)).status).toBe(200)
    expect((await payments.get(second.reference))?.status).toBe('paid')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('an online order puts back stock for all lines when payment or saving fails', async () => {
  const stockState: Record<string, number> = { 'cloud-nap-dog-bed': 2, 'slow-feeder-bowl': 2 }
  let takeCalls = 0
  let restoreCalls = 0
  const catalogue = {
    async read() {
      return { custom: [], hidden: [], stock: { ...stockState } }
    },
    async addProduct() {},
    async addStock(slug: string, units: number) {
      stockState[slug] = (stockState[slug] ?? 0) + units
      return stockState[slug]
    },
    async takeStock(lines: { slug: string; quantity: number }[]) {
      takeCalls += 1
      const totals = new Map<string, number>()
      for (const line of lines) totals.set(line.slug, (totals.get(line.slug) ?? 0) + line.quantity)
      for (const [slug, quantity] of totals) {
        if ((stockState[slug] ?? 0) < quantity) throw new Error('Not enough stock.')
      }
      for (const [slug, quantity] of totals) stockState[slug] = (stockState[slug] ?? 0) - quantity
    },
    async restoreStock(lines: { slug: string; quantity: number }[]) {
      restoreCalls += 1
      for (const line of lines) {
        if (line.slug in stockState) stockState[line.slug] += line.quantity
      }
    },
    async removeProduct() {},
  }
  const items = [
    { id: 'cloud-nap-dog-bed', quantity: 1 },
    { id: 'slow-feeder-bowl', quantity: 1 },
  ]
  const placeWith = (env: Record<string, unknown>, body: unknown = order({ payment: 'card', items })) =>
    app.request('https://example.test/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, env as any)

  const originalFetch = globalThis.fetch
  try {
    // Paystack does not start the payment.
    globalThis.fetch = (async () => Response.json({ status: false, message: 'Paystack is down' })) as unknown as typeof fetch
    const orders = createMemoryOrders()
    const payments = createMemoryPayments()
    const startFailed = await placeWith({ CATALOGUE: catalogue, ORDERS: orders, PAYMENTS: payments, PAYSTACK_SECRET_KEY: 'sk_test_example' })
    expect(startFailed.status).toBe(502)
    expect(stockState).toEqual({ 'cloud-nap-dog-bed': 2, 'slow-feeder-bowl': 2 })
    expect((await orders.list(10)).length).toBe(0)

    // Paystack starts the payment, but the payment record cannot be saved.
    globalThis.fetch = (async (input: any) => {
      const url = typeof input === 'string' ? input : input.url
      if (url === 'https://api.paystack.co/transaction/initialize') {
        return Response.json({ status: true, data: { authorization_url: 'https://checkout.paystack.com/abc123' } })
      }
      return new Response('not found', { status: 404 })
    }) as typeof fetch
    const brokenPayments = { ...createMemoryPayments(), async create() { throw new Error('D1 is down') } }
    const paymentFailed = await placeWith({ CATALOGUE: catalogue, ORDERS: createMemoryOrders(), PAYMENTS: brokenPayments, PAYSTACK_SECRET_KEY: 'sk_test_example' })
    expect(paymentFailed.status).toBe(503)
    expect(stockState).toEqual({ 'cloud-nap-dog-bed': 2, 'slow-feeder-bowl': 2 })

    // The payment record is saved, but the order cannot be saved.
    const cardOrders = createMemoryOrders()
    const brokenOrders = { ...cardOrders, async create() { throw new Error('D1 is down') } }
    const cardSaveFailed = await placeWith({ CATALOGUE: catalogue, ORDERS: brokenOrders, PAYMENTS: createMemoryPayments(), PAYSTACK_SECRET_KEY: 'sk_test_example' })
    expect(cardSaveFailed.status).toBe(503)
    expect(stockState).toEqual({ 'cloud-nap-dog-bed': 2, 'slow-feeder-bowl': 2 })

    // A bank transfer order cannot be saved.
    const transferSaveFailed = await placeWith(
      { CATALOGUE: catalogue, ORDERS: brokenOrders },
      order({ payment: 'transfer', items: [{ id: 'cloud-nap-dog-bed', quantity: 1 }] }),
    )
    expect(transferSaveFailed.status).toBe(503)
    expect(stockState).toEqual({ 'cloud-nap-dog-bed': 2, 'slow-feeder-bowl': 2 })
    expect(takeCalls).toBe(4)
    expect(restoreCalls).toBe(4)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('an online order takes stock for all lines at once and changes none when one line is short', async () => {
  const { stock, counts, catalogue } = stockCatalogue({ 'cloud-nap-dog-bed': 1, 'slow-feeder-bowl': 1 })
  const orders = createMemoryOrders()
  const response = await app.request(
    'https://example.test/api/orders',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        order({
          payment: 'transfer',
          items: [
            { id: 'cloud-nap-dog-bed', quantity: 1 },
            { id: 'slow-feeder-bowl', quantity: 2 },
          ],
        }),
      ),
    },
    { CATALOGUE: catalogue, ORDERS: orders } as any,
  )
  expect(response.status).toBe(409)
  expect(stock).toEqual({ 'cloud-nap-dog-bed': 1, 'slow-feeder-bowl': 1 })
  expect(counts.take).toBe(1)
  expect(counts.restore).toBe(0)
  expect((await orders.list(10)).length).toBe(0)
})

test('the stock batch endpoint takes or restores all lines atomically', async () => {
  const { stock, counts, catalogue } = stockCatalogue({ 'cloud-nap-dog-bed': 1, 'slow-feeder-bowl': 1 })
  const env = {
    CATALOGUE: catalogue,
    ADMIN_PASSCODE: 'test-admin',
    CASHIER_PASSCODE: 'test-cashier',
    SESSION_SECRET: 'test-secret',
  } as any
  const request = (body: unknown, cookie?: string, targetEnv: Record<string, unknown> = env) =>
    app.request(
      'https://example.test/api/catalogue/stock/batch',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
        body: JSON.stringify(body),
      },
      targetEnv as any,
    )
  const lines = [
    { slug: 'cloud-nap-dog-bed', quantity: 1 },
    { slug: 'slow-feeder-bowl', quantity: 1 },
  ]

  expect((await request({ action: 'take', lines })).status).toBe(401)

  const login = await app.request(
    'https://example.test/api/staff/login',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode: 'test-admin' }) },
    env,
  )
  expect(login.status).toBe(200)
  const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? ''
  expect(cookie).toStartWith('ip_staff=')

  const take = await request({ action: 'take', lines }, cookie)
  expect(take.status).toBe(200)
  expect(stock).toEqual({ 'cloud-nap-dog-bed': 0, 'slow-feeder-bowl': 0 })

  const restore = await request({ action: 'restore', lines }, cookie)
  expect(restore.status).toBe(200)
  expect(stock).toEqual({ 'cloud-nap-dog-bed': 1, 'slow-feeder-bowl': 1 })

  const short = await request(
    {
      action: 'take',
      lines: [
        { slug: 'cloud-nap-dog-bed', quantity: 1 },
        { slug: 'slow-feeder-bowl', quantity: 2 },
      ],
    },
    cookie,
  )
  expect(short.status).toBe(409)
  expect(stock).toEqual({ 'cloud-nap-dog-bed': 1, 'slow-feeder-bowl': 1 })
  expect(counts.take).toBe(2)
  expect(counts.restore).toBe(1)

  // A refund still restores after an admin removes the product from the shelf.
  const removed = stockCatalogue({}, ['slow-feeder-bowl'])
  const restoreRemoved = await request(
    { action: 'restore', lines: [{ slug: 'slow-feeder-bowl', quantity: 1 }] },
    cookie,
    { ...env, CATALOGUE: removed.catalogue },
  )
  expect(restoreRemoved.status).toBe(200)
  expect(removed.stock).toEqual({})
})

test('a placed order is saved on the server and can be read back by reference', async () => {
  const orders = createMemoryOrders()
  const env = { ORDERS: orders } as any
  const placed = await readJson(await app.request('https://example.test/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(order()),
  }, env))
  expect(placed.reference).toStartWith('PP-')

  const fetched = await app.request(`https://example.test/api/orders/${placed.reference}?email=sam%40example.com`, undefined, env)
  expect(fetched.status).toBe(200)
  const got = await readJson(fetched)
  expect(got.reference).toBe(placed.reference)
  expect(got.email).toBe('sam@example.com')
  expect(got.total).toBe(89000)
  expect(got.fulfilment).toBe('delivery')

  const wrongEmail = await app.request(`https://example.test/api/orders/${placed.reference}?email=other%40example.com`, undefined, env)
  expect(wrongEmail.status).toBe(404)

  const missing = await app.request('https://example.test/api/orders/PP-NOPE?email=sam%40example.com', undefined, env)
  expect(missing.status).toBe(404)
})
