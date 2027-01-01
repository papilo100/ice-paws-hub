import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'

import { bySlug, maxQuantity, piecePrice, type Product } from '../data/products'
import { careServices, petTypes } from '../data/services'
import { states, deliveryMethods, deliveryZones, orderShipping, paymentMethods, pickupPoints } from '../data/shipping'
import { homeForRole, type Role } from '../data/staff'
import { endSession, login, readSession, sameOrigin, type StaffEnv } from './auth'
import { buildProduct, d1Repo, mergeStockLines, type CatalogueData, type CatalogueRepo, type StockLine } from './catalogue'
import { askPawBot } from './paw-bot'
import { allowChatMessage, anthropicKey, buildChatSystem, chatEnabled, chatModel, parseChatMessages } from './chat'
import { d1Enquiries, type EnquiriesRepo, type Enquiry } from './enquiries'
import { d1Orders, findOrder, type OrdersRepo } from './orders'
import { d1AbandonedBags, type AbandonedBagsRepo, type AbandonedBag, type AbandonedBagItem } from './abandoned'
import { d1Sales, type SalesRepo, type SaleRecord } from './sales'
import { d1Payments, initializePayment, validWebhookSignature, verifyPayment, type PaymentRecord, type PaymentsRepo } from './payments'
import { notifyEnquiryReceived, notifyOrderPlaced, notifyOrderStatusChanged } from './notifications'
import type { OrderSummary } from '../data/orders'

// The Worker in front of the marketplace. The base catalogue ships with the app
// and staff changes (added products, removed products and stock) are saved in
// D1, so every visitor sees the same shelf. An order is priced from that
// catalogue rather than the browser, so the shipping cost and total the checkout
// shows are the ones the server returns.
type Env = StaffEnv & {
  ASSETS: Fetcher
  DB?: D1Database
  CATALOGUE?: CatalogueRepo
  PAYMENTS?: PaymentsRepo
  ORDERS?: OrdersRepo
  ENQUIRIES?: EnquiriesRepo
  ABANDONED_BAGS?: AbandonedBagsRepo
  SALES?: SalesRepo
  SITE_URL?: string
  PAYSTACK_SECRET_KEY?: string
  ANTHROPIC_API_KEY?: string
  ANTHROPIC_MODEL?: string
}

const catalogueRepo = (env: Env | undefined): CatalogueRepo | null => (env?.CATALOGUE ? env.CATALOGUE : env?.DB ? d1Repo(env.DB) : null)
const paymentsRepo = (env: Env | undefined): PaymentsRepo | null => (env?.PAYMENTS ? env.PAYMENTS : env?.DB ? d1Payments(env.DB) : null)
const ordersRepo = (env: Env | undefined): OrdersRepo | null => (env?.ORDERS ? env.ORDERS : env?.DB ? d1Orders(env.DB) : null)
const enquiriesRepo = (env: Env | undefined): EnquiriesRepo | null => (env?.ENQUIRIES ? env.ENQUIRIES : env?.DB ? d1Enquiries(env.DB) : null)
const abandonedBagsRepo = (env: Env | undefined): AbandonedBagsRepo | null => (env?.ABANDONED_BAGS ? env.ABANDONED_BAGS : env?.DB ? d1AbandonedBags(env.DB) : null)
const salesRepo = (env: Env | undefined): SalesRepo | null => (env?.SALES ? env.SALES : env?.DB ? d1Sales(env.DB) : null)
const paystackSecret = (env: Env | undefined) => env?.PAYSTACK_SECRET_KEY?.trim() ?? ''

// Online payment needs both the Paystack key and a store for payment records.
const onlinePaymentReady = (env: Env | undefined) => Boolean(paystackSecret(env) && paymentsRepo(env))

// A short, random order reference. Paystack accepts letters, digits and dashes.
function orderReference() {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  const text = Array.from(bytes, (byte) => (byte % 36).toString(36)).join('').toUpperCase()
  return `PP-${text}`
}

const app = new Hono<{ Bindings: Env }>()

// Headers for every response. The policy still allows the app's own inline style
// attributes and its local fonts and images.
app.use(
  '*',
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      fontSrc: ["'self'", 'data:'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'"],
    },
    referrerPolicy: 'strict-origin-when-cross-origin',
    xFrameOptions: 'DENY',
  }),
)

app.use('/api/*', bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: 'Request is too large.' }, 413) }))

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const isText = (value: unknown, min: number, max: number) => typeof value === 'string' && value.trim().length >= min && value.trim().length <= max

function addBusinessDays(from: Date, days: number) {
  const date = new Date(from)
  let added = 0
  while (added < days) {
    date.setDate(date.getDate() + 1)
    const day = date.getDay()
    if (day !== 0 && day !== 6) added += 1
  }
  return date
}

app.get('/api/health', (c) => c.json({ ok: true }))

// Demo checkout: validates the order and destination, prices the delivery and
// returns the reference and tracking a courier would issue. Replace the body
// with a Stripe Checkout session (secret via Sites → Secrets) or persist orders
// to D1 when you connect a database.
app.post('/api/orders', async (c) => {
  const order = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!order || typeof order !== 'object') return c.json({ error: 'Send the order as a JSON object.' }, 400)

  const email = typeof order.email === 'string' ? order.email.trim() : ''
  if (!emailPattern.test(email)) return c.json({ error: 'Enter a valid email address.' }, 400)

  const rawItems = order.items
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 100) return c.json({ error: 'Add between 1 and 100 items to your bag.' }, 400)

  const repo = catalogueRepo(c.env)
  let catalogue: CatalogueData | null = null
  if (repo) {
    try {
      catalogue = await repo.read()
    } catch {
      return c.json({ error: 'The shop catalogue is not available right now.' }, 503)
    }
  }

  let subtotal = 0
  const storedItems: { slug: string; option?: string; quantity: number; product: Product }[] = []
  for (const raw of rawItems) {
    const item = raw as { id?: unknown; quantity?: unknown; option?: unknown; product?: { name?: unknown; price?: unknown } } | null
    const id = item && typeof item.id === 'string' ? item.id : ''
    const removed = catalogue ? catalogue.hidden.includes(id) : false
    const product = id && !removed ? bySlug(id) : undefined
    // Products added by staff are saved in the server catalogue and priced from
    // there. A known catalogue item always uses the catalogue price, and canned
    // food is priced per piece (one can, pouch or tray). Only when no catalogue
    // storage is bound (local tests) does the page's price count.
    const custom = !product && catalogue && !removed ? catalogue.custom.find((p) => p.slug === id) : undefined
    const found = product ?? custom
    let price = found ? piecePrice(found) : undefined
    if (price === undefined && !catalogue && item?.product && typeof item.product === 'object') {
      const extra = item.product
      if (
        typeof extra.name === 'string' &&
        extra.name.trim().length >= 2 &&
        typeof extra.price === 'number' &&
        Number.isFinite(extra.price) &&
        extra.price > 0 &&
        extra.price <= 100_000_000
      ) {
        price = Math.round(extra.price * 100) / 100
      }
    }
    if (price === undefined) return c.json({ error: 'One of the items in your bag is no longer sold here.' }, 400)
    const quantity = item?.quantity
    const cap = found ? maxQuantity(found) : 99
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > cap) return c.json({ error: 'Check the quantities in your bag.' }, 400)
    subtotal += price * quantity
    const option = typeof item?.option === 'string' ? item.option : undefined
    const name = found ? found.name : item?.product && typeof item.product === 'object' && typeof item.product.name === 'string' ? item.product.name : id
    const storedProduct: Product = found ?? {
      slug: id,
      name,
      price,
      category: 'dogs',
      department: 'food',
      seller: 'shop',
      image: '',
      short: name,
      description: name,
      details: [],
      materials: 'Added by the shop.',
    }
    storedItems.push({ slug: id, option, quantity, product: storedProduct })
  }

  const fulfilment = order.fulfilment === undefined ? 'delivery' : order.fulfilment === 'delivery' || order.fulfilment === 'pickup' ? order.fulfilment : null
  if (!fulfilment) return c.json({ error: 'Choose delivery or collection.' }, 400)

  // Older pages send no payment method; they keep working with bank transfer,
  // which never charges a card by itself.
  const payment = order.payment === undefined ? 'transfer' : paymentMethods.find((option) => option.key === order.payment)?.key
  if (!payment) return c.json({ error: 'Choose a payment method.' }, 400)

  const destination = (order.shipping ?? {}) as Record<string, unknown>
  if (!isText(destination.name, 2, 80)) return c.json({ error: 'Add the name for the order.' }, 400)
  if (destination.phone !== undefined && destination.phone !== '' && !isText(destination.phone, 5, 24)) return c.json({ error: 'Check the phone number.' }, 400)

  const pickup = fulfilment === 'pickup' ? pickupPoints.find((point) => point.key === order.pickup) : undefined
  if (fulfilment === 'pickup' && !pickup) return c.json({ error: 'Choose a pickup point.' }, 400)

  if (fulfilment === 'delivery') {
    if (!isText(destination.address, 4, 120)) return c.json({ error: 'Add a street address for the delivery.' }, 400)
    if (!isText(destination.city, 2, 60)) return c.json({ error: 'Add a city for the delivery.' }, 400)
    // A postcode is optional here: many Nigerian addresses do not use one.
    if (destination.postcode !== undefined && destination.postcode !== '' && !isText(destination.postcode, 2, 12))
      return c.json({ error: 'Check the postcode.' }, 400)
    // `country` is still read so orders sent by an older page keep working.
    const state = destination.state ?? destination.country
    if (typeof state !== 'string' || !states.includes(state)) return c.json({ error: 'Choose a state we deliver to.' }, 400)
    if (destination.region !== undefined && destination.region !== '' && !isText(destination.region, 2, 60)) return c.json({ error: 'Check the area or LGA.' }, 400)
  }

  const method = fulfilment === 'pickup' ? deliveryMethods[0] : deliveryMethods.find((option) => option.key === order.method)
  if (!method) return c.json({ error: 'Choose a delivery speed.' }, 400)

  const zoneKey = fulfilment === 'delivery' && typeof order.deliveryZone === 'string' && deliveryZones.some((z) => z.key === order.deliveryZone)
    ? (order.deliveryZone as string)
    : fulfilment === 'delivery'
      ? 'gbada'
      : undefined

  // Lower the stock for the whole order in one call before it is saved or paid
  // for. If any line is short, no line changes and the order is refused.
  const stockRepo = catalogueRepo(c.env)
  const stockLines = storedItems.map((item) => ({ slug: item.slug, quantity: item.quantity }))
  if (stockRepo) {
    try {
      await stockRepo.takeStock(stockLines)
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (message.toLowerCase().includes('not enough stock')) {
        return c.json({ error: 'Not enough stock for one of the items in your bag.' }, 409)
      }
      return c.json({ error: 'The shop catalogue is not available right now.' }, 503)
    }
  }
  const putStockBack = async () => {
    if (!stockRepo) return
    await stockRepo.restoreStock(stockLines).catch(() => {})
  }

  const goods = Math.round(subtotal * 100) / 100
  const shipping = orderShipping(goods, fulfilment, method.key, zoneKey)
  const total = Math.round((goods + shipping) * 100) / 100
  const now = new Date()
  const stamp = now.getTime()
  const reference = orderReference()

  const storedOrder: OrderSummary = {
    status: 'pending',
    statusUpdatedAt: now.toISOString(),
    reference,
    email,
    items: storedItems,
    subtotal: goods,
    shipping,
    total,
    fulfilment,
    pickup,
    method: method.key,
    deliveryZone: zoneKey,
    payment,
    destination: {
      name: String(destination.name ?? '').trim(),
      address: String(destination.address ?? '').trim(),
      city: String(destination.city ?? '').trim(),
      region: String(destination.region ?? '').trim(),
      postcode: String(destination.postcode ?? '').trim(),
      state: String(destination.state ?? destination.country ?? '').trim(),
      phone: String(destination.phone ?? '').trim(),
    },
    carrier: fulfilment === 'pickup' ? 'Ice Paw’s Hub collection' : 'Ice Paw’s Hub Courier',
    tracking: `PP${String(stamp).slice(-9)}`,
    eta: addBusinessDays(now, fulfilment === 'pickup' ? 1 : method.days).toISOString(),
    placedAt: now.toISOString(),
  }

  const orderBody = {
    reference,
    carrier: fulfilment === 'pickup' ? 'Ice Paw’s Hub collection' : 'Ice Paw’s Hub Courier',
    tracking: `PP${String(stamp).slice(-9)}`,
    eta: addBusinessDays(now, fulfilment === 'pickup' ? 1 : method.days).toISOString(),
    fulfilment,
    payment,
    pickup: pickup ? { name: pickup.name, address: pickup.address } : null,
    method: method.key,
    deliveryZone: zoneKey,
    subtotal: goods,
    shipping,
    total,
  }

  if (payment !== 'card') {
    const orders = ordersRepo(c.env)
    if (orders) {
      try {
        await orders.create(storedOrder)
      } catch {
        await putStockBack()
        return c.json({ error: 'The order could not be saved. Try again.' }, 503)
      }
    }
    await notifyOrderPlaced(storedOrder, c.env)
    return c.json(orderBody)
  }

  // Online payment: start a Paystack checkout in Naira and save a pending
  // record so the payment can be checked later on the server.
  const secret = paystackSecret(c.env)
  const payments = paymentsRepo(c.env)
  if (!secret || !payments) {
    await putStockBack()
    return c.json({ error: 'Online payment is not switched on yet. Choose bank transfer.' }, 503)
  }
  const amountKobo = Math.round(total * 100)
  const callbackUrl = `${new URL(c.req.url).origin}/order/${reference}`
  const started = await initializePayment(secret, { email, amountKobo, reference, callbackUrl })
  if ('error' in started) {
    await putStockBack()
    return c.json({ error: `Could not start the online payment: ${started.error} Try again or choose bank transfer.` }, 502)
  }
  const record: PaymentRecord = { reference, email, amount: amountKobo, status: 'pending', gatewayRef: reference, createdAt: stamp }
  try {
    await payments.create(record)
  } catch {
    await putStockBack()
    return c.json({ error: 'The payment could not be saved. Try again or choose bank transfer.' }, 503)
  }
  const orders = ordersRepo(c.env)
  if (orders) {
    try {
      await orders.create(storedOrder)
    } catch {
      await putStockBack()
      return c.json({ error: 'The order could not be saved. Try again or choose bank transfer.' }, 503)
    }
  }
  await notifyOrderPlaced(storedOrder, c.env)
  return c.json({ ...orderBody, authorizationUrl: started.url })
})

// Payment section: tells the checkout whether online payment is switched on, and
// holds the endpoints the order page uses to check, retry and confirm a payment.
app.get('/api/payments/config', (c) => c.json({ online: onlinePaymentReady(c.env) }, 200, { 'cache-control': 'no-store' }))

// Starts a new Paystack attempt for an order that is still unpaid. A new gateway
// reference is used each time, so a cancelled attempt can be paid again.
app.post('/api/payments/start', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403)
  const body = await c.req.json<{ reference?: unknown }>().catch(() => null)
  const reference = typeof body?.reference === 'string' ? body.reference.trim() : ''
  if (!reference) return c.json({ error: 'Choose the order to pay for.' }, 400)
  const secret = paystackSecret(c.env)
  const payments = paymentsRepo(c.env)
  if (!secret || !payments) return c.json({ error: 'Online payment is not switched on yet.' }, 503)
  let record: PaymentRecord | null
  try {
    record = await payments.get(reference)
  } catch {
    return c.json({ error: 'Payments are not available right now.' }, 503)
  }
  if (!record) return c.json({ error: 'We could not find a payment for this order.' }, 404)
  if (record.status === 'paid') return c.json({ paid: true })

  const gatewayRef = `${record.reference}-R${Date.now().toString(36).toUpperCase().slice(-5)}`
  const callbackUrl = `${new URL(c.req.url).origin}/order/${record.reference}`
  const started = await initializePayment(secret, { email: record.email, amountKobo: record.amount, reference: gatewayRef, callbackUrl })
  if ('error' in started) return c.json({ error: `Could not start the online payment: ${started.error}` }, 502)
  try {
    await payments.setGatewayRef(record.reference, gatewayRef)
    if (record.status !== 'pending') await payments.setStatus(record.reference, 'pending')
  } catch {
    return c.json({ error: 'The payment could not be saved. Try again.' }, 503)
  }
  return c.json({ authorizationUrl: started.url })
})

// Checks a payment with Paystack on the server. Only a success for the exact
// amount in Naira marks the order paid.
app.get('/api/payments/verify', async (c) => {
  const reference = (c.req.query('reference') ?? '').trim()
  if (!reference) return c.json({ error: 'Choose the order to check.' }, 400, { 'cache-control': 'no-store' })
  const secret = paystackSecret(c.env)
  const payments = paymentsRepo(c.env)
  if (!secret || !payments) return c.json({ status: 'unavailable', error: 'Online payment is not switched on yet.' }, 503, { 'cache-control': 'no-store' })
  let record: PaymentRecord | null
  try {
    record = await payments.get(reference)
  } catch {
    return c.json({ status: 'unavailable', error: 'Payments are not available right now.' }, 503, { 'cache-control': 'no-store' })
  }
  if (!record) return c.json({ status: 'unknown' }, 404, { 'cache-control': 'no-store' })
  if (record.status === 'paid') return c.json({ status: 'paid' }, 200, { 'cache-control': 'no-store' })

  const checked = await verifyPayment(secret, record.gatewayRef)
  if (!checked) return c.json({ status: 'pending', error: 'Could not check the payment with Paystack right now.' }, 502, { 'cache-control': 'no-store' })
  const paidHere = checked.state === 'success' && checked.amount === record.amount && checked.currency === 'NGN'
  try {
    if (paidHere) {
      await payments.setStatus(record.reference, 'paid', Date.now())
      const orders = ordersRepo(c.env)
      if (orders) {
        try {
          const updated = await orders.updateStatus(record.reference, 'paid')
          if (updated) await notifyOrderStatusChanged(updated, 'paid', c.env)
        } catch {
          // Best effort: a failed status update must not fail the payment check.
        }
      }
      return c.json({ status: 'paid' }, 200, { 'cache-control': 'no-store' })
    }
    if (checked.state === 'failed') {
      await payments.setStatus(record.reference, 'failed')
      return c.json({ status: 'failed' }, 200, { 'cache-control': 'no-store' })
    }
  } catch {
    return c.json({ status: 'pending', error: 'Payments are not available right now.' }, 503, { 'cache-control': 'no-store' })
  }
  return c.json({ status: 'pending' }, 200, { 'cache-control': 'no-store' })
})

// Paystack webhook: confirms a payment even if the customer never returns to the
// order page. The signature is checked against the secret key first.
app.post('/api/payments/webhook', async (c) => {
  const secret = paystackSecret(c.env)
  const payments = paymentsRepo(c.env)
  if (!secret || !payments) return c.json({ error: 'Online payment is not switched on yet.' }, 503)
  const raw = await c.req.text()
  if (!(await validWebhookSignature(secret, raw, c.req.header('x-paystack-signature')))) {
    return c.json({ error: 'Invalid signature.' }, 401)
  }
  const event = (() => {
    try {
      return JSON.parse(raw) as { event?: unknown; data?: { reference?: unknown; amount?: unknown; currency?: unknown; status?: unknown } }
    } catch {
      return null
    }
  })()
  if (!event || event.event !== 'charge.success' || !event.data) return c.json({ ok: true })
  const gatewayRef = typeof event.data.reference === 'string' ? event.data.reference : ''
  const amount = Math.round(Number(event.data.amount) || 0)
  const currency = String(event.data.currency ?? '').toUpperCase()
  if (!gatewayRef || String(event.data.status ?? '').toLowerCase() !== 'success' || currency !== 'NGN') return c.json({ ok: true })
  try {
    const record = await payments.findByGatewayRef(gatewayRef)
    if (record && record.status !== 'paid' && amount === record.amount) {
      await payments.setStatus(record.reference, 'paid', Date.now())
      const orders = ordersRepo(c.env)
      if (orders) {
        try {
          const updated = await orders.updateStatus(record.reference, 'paid')
          if (updated) await notifyOrderStatusChanged(updated, 'paid', c.env)
        } catch {
          // Best effort.
        }
      }
    }
  } catch {
    return c.json({ error: 'Payments are not available right now.' }, 503)
  }
  return c.json({ ok: true })
})

// Boarding and grooming enquiries. Nothing is booked or charged here: the request
// is validated, saved in D1 and given a reference so the shop can answer it by
// hand from the admin desk. Sending an email needs an email provider secret.
const datePattern = /^\d{4}-\d{2}-\d{2}$/
const isDate = (value: unknown) => typeof value === 'string' && datePattern.test(value) && !Number.isNaN(Date.parse(value))

function enquiryReference() {
  const bytes = crypto.getRandomValues(new Uint8Array(4))
  const text = Array.from(bytes, (byte) => (byte % 36).toString(36)).join('').toUpperCase()
  return `ENQ-${text}`
}

app.post('/api/enquiries', async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!body || typeof body !== 'object') return c.json({ error: 'Send the enquiry as a JSON object.' }, 400)

  if (!isText(body.name, 2, 80)) return c.json({ error: 'Add your name so we know who to reply to.' }, 400)
  if (typeof body.email !== 'string' || !emailPattern.test(body.email.trim())) return c.json({ error: 'Enter a valid email address.' }, 400)
  if (body.phone !== undefined && body.phone !== '' && !isText(body.phone, 5, 24)) return c.json({ error: 'Check the phone number.' }, 400)

  const service = careServices.find((option) => option.key === body.service)
  if (!service) return c.json({ error: 'Choose a boarding or grooming service.' }, 400)
  if (!isText(body.petName, 1, 40)) return c.json({ error: "Add your pet's name." }, 400)
  if (typeof body.petType !== 'string' || !(petTypes as readonly string[]).includes(body.petType)) return c.json({ error: 'Choose what kind of pet it is.' }, 400)

  if (body.startDate !== undefined && body.startDate !== '' && !isDate(body.startDate)) return c.json({ error: 'Check the preferred date.' }, 400)
  if (body.endDate !== undefined && body.endDate !== '' && !isDate(body.endDate)) return c.json({ error: 'Check the collection date.' }, 400)
  if (isDate(body.startDate) && isDate(body.endDate) && String(body.endDate) < String(body.startDate)) {
    return c.json({ error: 'The collection date is before the drop-off date.' }, 400)
  }
  if (body.notes !== undefined && body.notes !== '' && !isText(body.notes, 1, 500)) return c.json({ error: 'Keep the notes under 500 characters.' }, 400)

  const enquiries = enquiriesRepo(c.env)
  if (!enquiries) return c.json({ error: 'Enquiries are not available right now.' }, 503)
  const enquiry: Enquiry = {
    reference: enquiryReference(),
    name: String(body.name).trim(),
    email: String(body.email).trim(),
    phone: typeof body.phone === 'string' ? body.phone.trim() : '',
    service: service.key,
    serviceName: service.name,
    petName: String(body.petName).trim(),
    petType: String(body.petType),
    startDate: typeof body.startDate === 'string' ? body.startDate : '',
    endDate: typeof body.endDate === 'string' ? body.endDate : '',
    notes: typeof body.notes === 'string' ? body.notes.trim() : '',
    createdAt: new Date().toISOString(),
  }
  try {
    await enquiries.create(enquiry)
  } catch {
    return c.json({ error: 'The enquiry could not be saved. Try again.' }, 503)
  }

  await notifyEnquiryReceived(enquiry, c.env)

  return c.json({
    ok: true,
    reference: enquiry.reference,
    service: service.name,
    price: service.price,
  })
})

// Saved boarding and grooming enquiries, for staff signed in at the admin desk.
app.get('/api/enquiries', async (c) => {
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401, { 'cache-control': 'no-store' })
  const enquiries = enquiriesRepo(c.env)
  if (!enquiries) return c.json({ enquiries: [] }, 200, { 'cache-control': 'no-store' })
  const limit = Number(c.req.query('limit') ?? 50)
  try {
    const list = await enquiries.list(Number.isFinite(limit) ? limit : 50)
    return c.json({ enquiries: list }, 200, { 'cache-control': 'no-store' })
  } catch {
    return c.json({ error: 'Enquiries are not available right now.' }, 503, { 'cache-control': 'no-store' })
  }
})

app.post('/api/newsletter', async (c) => {
  const body = await c.req.json<{ email?: unknown }>().catch(() => null)
  if (typeof body?.email !== 'string' || !emailPattern.test(body.email)) return c.json({ error: 'Enter a valid email address.' }, 400)
  return c.json({ ok: true, demo: true })
})

// Abandoned bag recovery: save a customer's bag with a secret token so a nudge
// (email or WhatsApp) can link back to it and finish checkout. Nothing is
// charged here; the bag is only stored until the customer checks out or it
// expires.
function abandonedBagToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

app.post('/api/bags/abandoned', async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!body || typeof body !== 'object') return c.json({ error: 'Send the bag as a JSON object.' }, 400)
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  if (!emailPattern.test(email)) return c.json({ error: 'Enter a valid email address.' }, 400)
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  const rawItems = body.items
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 100) return c.json({ error: 'Add between 1 and 100 items to your bag.' }, 400)
  const items: AbandonedBagItem[] = []
  for (const raw of rawItems) {
    const item = raw as { slug?: unknown; quantity?: unknown; option?: unknown; name?: unknown } | null
    const slug = item && typeof item.slug === 'string' ? item.slug.trim() : ''
    if (!slug) return c.json({ error: 'Check the items in your bag.' }, 400)
    const quantity = item?.quantity
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return c.json({ error: 'Check the quantities in your bag.' }, 400)
    items.push({
      slug,
      option: typeof item?.option === 'string' ? item.option : undefined,
      quantity,
      name: typeof item?.name === 'string' ? item.name : undefined,
    })
  }
  const repo = abandonedBagsRepo(c.env)
  if (!repo) return c.json({ error: 'Bag saving is not available right now.' }, 503)
  const token = abandonedBagToken()
  const bag: AbandonedBag = { token, email, phone, items, createdAt: new Date().toISOString() }
  try {
    await repo.create(bag)
  } catch {
    return c.json({ error: 'The bag could not be saved. Try again.' }, 503)
  }
  const origin = new URL(c.req.url).origin
  return c.json({ ok: true, token, restoreUrl: `${origin}/?bag=${token}` }, 201)
})

app.get('/api/bags/abandoned/:token', async (c) => {
  const token = c.req.param('token').trim()
  if (!token) return c.json({ error: 'Choose the bag to open.' }, 400, { 'cache-control': 'no-store' })
  const repo = abandonedBagsRepo(c.env)
  if (!repo) return c.json({ error: 'Bags are not available right now.' }, 503, { 'cache-control': 'no-store' })
  let bag: AbandonedBag | null
  try {
    bag = await repo.get(token)
  } catch {
    return c.json({ error: 'Bags are not available right now.' }, 503, { 'cache-control': 'no-store' })
  }
  if (!bag) return c.json({ error: 'We could not find that bag.' }, 404, { 'cache-control': 'no-store' })
  return c.json({ ok: true, email: bag.email, items: bag.items }, 200, { 'cache-control': 'no-store' })
})

app.delete('/api/bags/abandoned/:token', async (c) => {
  const token = c.req.param('token').trim()
  if (!token) return c.json({ error: 'Choose the bag to clear.' }, 400)
  const repo = abandonedBagsRepo(c.env)
  if (!repo) return c.json({ error: 'Bags are not available right now.' }, 503)
  try {
    await repo.remove(token)
  } catch {
    return c.json({ error: 'The bag could not be cleared. Try again.' }, 503)
  }
  return c.json({ ok: true })
})

// Paw Bot, the shop chat helper: the button asks whether the chat is on, and questions go to
// Anthropic Claude with shop facts and product matches. The API key stays on the
// server; without it the button stays hidden.
app.get('/api/chat/config', (c) => c.json({ enabled: chatEnabled(c.env) }, 200, { 'cache-control': 'no-store' }))

app.post('/api/chat', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403)
  const apiKey = anthropicKey(c.env)
  if (!apiKey) return c.json({ error: 'Paw Bot is not switched on yet.' }, 503, { 'cache-control': 'no-store' })
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return c.json({ error: 'Send the chat message as a JSON object.' }, 400)
  const messages = parseChatMessages(body.messages)
  if (typeof messages === 'string') return c.json({ error: messages }, 400)
  const client = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
  if (!allowChatMessage(client)) return c.json({ error: 'Too many messages. Wait a few minutes and try again.' }, 429, { 'cache-control': 'no-store' })

  let catalogue: CatalogueData | null = null
  const repo = catalogueRepo(c.env)
  if (repo) {
    try {
      catalogue = await repo.read()
    } catch {
      catalogue = null
    }
  }
  const orders = ordersRepo(c.env)
  const lookupOrder = async (reference: string, email: string) => {
    if (!orders) return 'We could not find an order with that reference and email.'
    const order = await findOrder(orders, reference, email)
    if (!order) return 'We could not find an order with that reference and email.'
    return `Order ${order.reference}: ${order.fulfilment === 'pickup' ? 'collection' : 'delivery'}, payment ${order.payment}, total ${Math.round(order.total * 100) / 100} Naira, placed ${order.placedAt}.`
  }
  const question = messages[messages.length - 1].content
  try {
    const reply = await askPawBot(apiKey, chatModel(c.env), buildChatSystem(question, catalogue), messages, catalogue, lookupOrder)
    return c.json({ reply }, 200, { 'cache-control': 'no-store' })
  } catch {
    return c.json({ error: 'Paw Bot could not answer right now. Try again.' }, 502, { 'cache-control': 'no-store' })
  }
})

// Staff sessions. The passcodes are Worker secrets (see src/worker/auth.ts); a
// match is swapped for a signed HttpOnly cookie the page cannot read or forge.
app.get('/api/staff/session', async (c) => {
  const user = await readSession(c)
  return user
    ? c.json({ user }, 200, { 'cache-control': 'no-store' })
    : c.json({ error: 'Sign in first.' }, 401, { 'cache-control': 'no-store' })
})

app.post('/api/staff/login', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403)
  const body = await c.req.json<{ passcode?: unknown }>().catch(() => null)
  const result = await login(c, typeof body?.passcode === 'string' ? body.passcode : '')
  if ('error' in result) return c.json({ error: result.error }, result.status)
  return c.json({ user: result.user }, 200, { 'cache-control': 'no-store' })
})

app.post('/api/staff/logout', (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403)
  endSession(c)
  return c.json({ ok: true }, 200, { 'cache-control': 'no-store' })
})

// Live catalogue: added products, removed products and stock, saved in D1 so
// every visitor sees the same shelf. Reading is public; adding a product or
// stock needs an admin or cashier session, and removing needs an admin.
app.get('/api/catalogue', async (c) => {
  const repo = catalogueRepo(c.env)
  if (!repo) return c.json({ custom: [], hidden: [], stock: {} }, 200, { 'cache-control': 'no-store' })
  try {
    const data = await repo.read()
    return c.json(data, 200, { 'cache-control': 'no-store' })
  } catch {
    return c.json({ error: 'The shop catalogue is not available right now.' }, 503, { 'cache-control': 'no-store' })
  }
})

app.post('/api/catalogue/products', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403)
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401)
  const repo = catalogueRepo(c.env)
  if (!repo) return c.json({ error: 'The shop catalogue is not available right now.' }, 503)
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return c.json({ error: 'Send the product as a JSON object.' }, 400)
  try {
    const data = await repo.read()
    const built = buildProduct(body, data.custom)
    if (!built.product || built.stock === undefined) return c.json({ error: built.error ?? 'Could not add the product.' }, 400)
    await repo.addProduct(built.product, built.stock)
    return c.json({ product: built.product, stock: built.stock }, 201, { 'cache-control': 'no-store' })
  } catch {
    return c.json({ error: 'The shop catalogue is not available right now.' }, 503)
  }
})

app.post('/api/catalogue/stock', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403)
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401)
  const repo = catalogueRepo(c.env)
  if (!repo) return c.json({ error: 'The shop catalogue is not available right now.' }, 503)
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  const slug = body && typeof body.slug === 'string' ? body.slug : ''
  const units = body ? Number(body.units) : NaN
  if (!slug) return c.json({ error: 'Choose a product.' }, 400)
  if (!Number.isFinite(units) || units <= 0) return c.json({ error: 'Enter a stock amount above zero.' }, 400)
  if (units > 1_000_000) return c.json({ error: 'Enter a stock amount under one million.' }, 400)
  try {
    const data = await repo.read()
    const exists = data.custom.some((p) => p.slug === slug) || (bySlug(slug) !== undefined && !data.hidden.includes(slug))
    if (!exists) return c.json({ error: 'Product not found.' }, 404)
    const quantity = await repo.addStock(slug, Math.floor(units))
    return c.json({ slug, quantity }, 200, { 'cache-control': 'no-store' })
  } catch {
    return c.json({ error: 'The shop catalogue is not available right now.' }, 503)
  }
})

// Takes or restores every line in one call. Staff use this for till sales and
// refunds, and an online order uses the same atomic store method.
app.post('/api/catalogue/stock/batch', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403)
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401)
  const repo = catalogueRepo(c.env)
  if (!repo) return c.json({ error: 'The shop catalogue is not available right now.' }, 503)
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return c.json({ error: 'Send the stock change as a JSON object.' }, 400)
  const action = body.action === 'take' || body.action === 'restore' ? body.action : null
  if (!action) return c.json({ error: 'Choose take or restore.' }, 400)
  const rawLines = body.lines
  if (!Array.isArray(rawLines) || rawLines.length === 0 || rawLines.length > 200) {
    return c.json({ error: 'Add between 1 and 200 stock lines.' }, 400)
  }
  const lines: StockLine[] = []
  for (const raw of rawLines) {
    const line = raw as { slug?: unknown; quantity?: unknown } | null
    const slug = line && typeof line.slug === 'string' ? line.slug.trim() : ''
    const quantity = line && typeof line.quantity === 'number' ? line.quantity : NaN
    if (!slug || !Number.isInteger(quantity) || quantity <= 0) return c.json({ error: 'Check the stock lines.' }, 400)
    if (quantity > 1_000_000) return c.json({ error: 'Enter a stock amount under one million.' }, 400)
    lines.push({ slug, quantity })
  }
  const merged = mergeStockLines(lines)
  try {
    if (action === 'take') {
      const data = await repo.read()
      const customSlugs = new Set(data.custom.map((p) => p.slug))
      const hidden = new Set(data.hidden)
      for (const line of merged) {
        const exists = customSlugs.has(line.slug) || (bySlug(line.slug) !== undefined && !hidden.has(line.slug))
        if (!exists) return c.json({ error: 'Product not found.' }, 404)
      }
      await repo.takeStock(merged)
    } else {
      // A refund still works after the product is removed from the shelf.
      await repo.restoreStock(merged)
    }
    return c.json({ ok: true }, 200, { 'cache-control': 'no-store' })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (action === 'take' && message.toLowerCase().includes('not enough stock')) {
      return c.json({ error: 'Not enough stock for one of the items.' }, 409)
    }
    return c.json({ error: 'The shop catalogue is not available right now.' }, 503)
  }
})

app.post('/api/catalogue/remove', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403)
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401)
  if (user.role !== 'admin') return c.json({ error: 'Only an admin can remove products from the shelf.' }, 403)
  const repo = catalogueRepo(c.env)
  if (!repo) return c.json({ error: 'The shop catalogue is not available right now.' }, 503)
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  const slug = body && typeof body.slug === 'string' ? body.slug : ''
  if (!slug) return c.json({ error: 'Choose a product.' }, 400)
  try {
    const data = await repo.read()
    const isCustom = data.custom.some((p) => p.slug === slug)
    const isBase = bySlug(slug) !== undefined && !data.hidden.includes(slug)
    if (!isCustom && !isBase) return c.json({ error: 'Product not found.' }, 404)
    await repo.removeProduct(slug, isCustom)
    return c.json({ ok: true }, 200, { 'cache-control': 'no-store' })
  } catch {
    return c.json({ error: 'The shop catalogue is not available right now.' }, 503)
  }
})

// Online orders saved on the server, so the admin desk and the till show orders
// placed on any device. A single order can be looked up by its reference.
async function paymentStatusFor(order: OrderSummary, env: Env) {
  if (order.payment !== 'card') return 'n/a'
  const payments = paymentsRepo(env)
  if (!payments) return 'unknown'
  try {
    const record = await payments.get(order.reference)
    return record?.status ?? 'unknown'
  } catch {
    return 'unknown'
  }
}

app.get('/api/orders/:reference', async (c) => {
  const reference = c.req.param('reference').trim()
  if (!reference) return c.json({ error: 'Choose the order to look up.' }, 400, { 'cache-control': 'no-store' })
  const email = (c.req.query('email') ?? '').trim().toLowerCase()
  if (!email) return c.json({ error: 'Enter the email used for the order.' }, 400, { 'cache-control': 'no-store' })
  const orders = ordersRepo(c.env)
  if (!orders) return c.json({ error: 'Orders are not available right now.' }, 503, { 'cache-control': 'no-store' })
  let order: OrderSummary | null
  try {
    order = await findOrder(orders, reference, email)
  } catch {
    return c.json({ error: 'Orders are not available right now.' }, 503, { 'cache-control': 'no-store' })
  }
  if (!order) {
    return c.json({ error: 'We could not find an order with that reference and email.' }, 404, { 'cache-control': 'no-store' })
  }
  const paymentStatus = await paymentStatusFor(order, c.env)
  return c.json({ ...order, paymentStatus }, 200, { 'cache-control': 'no-store' })
})

app.get('/api/orders', async (c) => {
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401, { 'cache-control': 'no-store' })
  const orders = ordersRepo(c.env)
  if (!orders) return c.json({ orders: [] }, 200, { 'cache-control': 'no-store' })
  const limit = Number(c.req.query('limit') ?? 50)
  try {
    const list = await orders.list(Number.isFinite(limit) ? limit : 50)
    const enriched = await Promise.all(list.map(async (order) => ({ ...order, paymentStatus: await paymentStatusFor(order, c.env) })))
    return c.json({ orders: enriched }, 200, { 'cache-control': 'no-store' })
  } catch {
    return c.json({ error: 'Orders are not available right now.' }, 503, { 'cache-control': 'no-store' })
  }
})

// Staff-only: advance an online order through its status lifecycle. Each change
// sends a status email to the customer. Best-effort: a failed email never fails
// the request.
app.post('/api/orders/:reference/status', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403, { 'cache-control': 'no-store' })
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401, { 'cache-control': 'no-store' })
  const reference = c.req.param('reference').trim()
  if (!reference) return c.json({ error: 'Choose the order to update.' }, 400, { 'cache-control': 'no-store' })
  let body: { status?: unknown } | null = null
  try {
    body = await c.req.json()
  } catch {
    body = null
  }
  const status = typeof body?.status === 'string' ? body.status.trim().toLowerCase() : ''
  const allowed = ['pending', 'paid', 'packed', 'shipped', 'delivered', 'cancelled']
  if (!allowed.includes(status)) return c.json({ error: 'That status is not recognised.' }, 400, { 'cache-control': 'no-store' })
  const orders = ordersRepo(c.env)
  if (!orders) return c.json({ error: 'Orders are not available right now.' }, 503, { 'cache-control': 'no-store' })
  try {
    const updated = await orders.updateStatus(reference, status as any)
    if (!updated) return c.json({ error: 'We could not find that order.' }, 404, { 'cache-control': 'no-store' })
    await notifyOrderStatusChanged(updated, status as any, c.env)
    return c.json({ order: updated }, 200, { 'cache-control': 'no-store' })
  } catch {
    return c.json({ error: 'The order could not be updated. Try again.' }, 503, { 'cache-control': 'no-store' })
  }
})

// Staff-only: assign a rider and tracking link to an order.
app.post('/api/orders/:reference/rider', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403, { 'cache-control': 'no-store' })
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401, { 'cache-control': 'no-store' })
  const reference = c.req.param('reference').trim()
  let body: { name?: unknown; phone?: unknown; trackingUrl?: unknown } | null = null
  try {
    body = await c.req.json()
  } catch {
    body = null
  }
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const phone = typeof body?.phone === 'string' ? body.phone.trim() : ''
  const trackingUrl = typeof body?.trackingUrl === 'string' ? body.trackingUrl.trim() : ''
  if (!name) return c.json({ error: 'Add the rider name.' }, 400, { 'cache-control': 'no-store' })
  const orders = ordersRepo(c.env)
  if (!orders) return c.json({ error: 'Orders are not available right now.' }, 503, { 'cache-control': 'no-store' })
  try {
    const updated = await orders.updateRider(reference, { name, phone, trackingUrl })
    if (!updated) return c.json({ error: 'We could not find that order.' }, 404, { 'cache-control': 'no-store' })
    return c.json({ order: updated }, 200, { 'cache-control': 'no-store' })
  } catch {
    return c.json({ error: 'The rider could not be saved. Try again.' }, 503, { 'cache-control': 'no-store' })
  }
})

// Walk-in till sales saved on the server, so the admin desk and the till agree
// across devices. Creating and listing them needs a signed-in staff session.
app.get('/api/sales', async (c) => {
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401, { 'cache-control': 'no-store' })
  const sales = salesRepo(c.env)
  if (!sales) return c.json({ sales: [] }, 200, { 'cache-control': 'no-store' })
  const limit = Number(c.req.query('limit') ?? 50)
  try {
    const list = await sales.list(Number.isFinite(limit) ? limit : 50)
    return c.json({ sales: list }, 200, { 'cache-control': 'no-store' })
  } catch {
    return c.json({ error: 'Sales are not available right now.' }, 503, { 'cache-control': 'no-store' })
  }
})

app.get('/api/sales/:reference', async (c) => {
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401, { 'cache-control': 'no-store' })
  const reference = c.req.param('reference').trim()
  if (!reference) return c.json({ error: 'Choose the sale to look up.' }, 400, { 'cache-control': 'no-store' })
  const sales = salesRepo(c.env)
  if (!sales) return c.json({ error: 'Sales are not available right now.' }, 503, { 'cache-control': 'no-store' })
  try {
    const sale = await sales.get(reference)
    if (!sale) return c.json({ error: 'We could not find that sale.' }, 404, { 'cache-control': 'no-store' })
    return c.json(sale, 200, { 'cache-control': 'no-store' })
  } catch {
    return c.json({ error: 'Sales are not available right now.' }, 503, { 'cache-control': 'no-store' })
  }
})

app.post('/api/sales', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403)
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401)
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return c.json({ error: 'Send the sale as a JSON object.' }, 400)

  const reference = typeof body.reference === 'string' && body.reference.trim() ? body.reference.trim() : `TILL-${Date.now().toString(36).toUpperCase().slice(-6)}`
  const at = typeof body.at === 'string' && body.at.trim() ? body.at.trim() : new Date().toISOString()
  const rawLines = body.lines
  if (!Array.isArray(rawLines) || rawLines.length === 0 || rawLines.length > 100) return c.json({ error: 'Add between 1 and 100 lines to the sale.' }, 400)
  const lines: SaleRecord['lines'] = []
  for (const raw of rawLines) {
    const line = raw as { slug?: unknown; name?: unknown; price?: unknown; quantity?: unknown } | null
    const slug = line && typeof line.slug === 'string' ? line.slug.trim() : ''
    if (!slug) return c.json({ error: 'Check the lines in the sale.' }, 400)
    const quantity = line?.quantity
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) return c.json({ error: 'Check the quantities in the sale.' }, 400)
    const price = line?.price
    if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) return c.json({ error: 'Check the prices in the sale.' }, 400)
    lines.push({
      slug,
      name: typeof line?.name === 'string' && line.name.trim() ? line.name.trim() : slug,
      price,
      quantity,
    })
  }
  const total = body.total
  if (typeof total !== 'number' || !Number.isFinite(total) || total < 0) return c.json({ error: 'Check the sale total.' }, 400)
  let payment: SaleRecord['payment'] = 'cash'
  if (body.payment !== undefined) {
    if (body.payment !== 'cash' && body.payment !== 'card' && body.payment !== 'transfer') return c.json({ error: 'Choose a payment method.' }, 400)
    payment = body.payment
  }
  const tendered = typeof body.tendered === 'number' && Number.isFinite(body.tendered) ? body.tendered : undefined
  const change = typeof body.change === 'number' && Number.isFinite(body.change) ? body.change : undefined
  const sale: SaleRecord = {
    reference,
    at,
    lines,
    total,
    payment,
    tendered,
    change,
    cashier: typeof body.cashier === 'string' && body.cashier.trim() ? body.cashier.trim() : user.name,
    cashierEmail: typeof body.cashierEmail === 'string' && body.cashierEmail.trim() ? body.cashierEmail.trim() : user.email,
    orderMethod: body.orderMethod === 'online' ? 'online' : 'walk-in',
    refunded: body.refunded === true,
    refundedAt: typeof body.refundedAt === 'string' ? body.refundedAt : undefined,
  }

  const repo = salesRepo(c.env)
  if (!repo) return c.json({ error: 'Sales are not available right now.' }, 503)
  try {
    await repo.create(sale)
  } catch {
    return c.json({ error: 'The sale could not be saved. Try again.' }, 503)
  }
  return c.json({ ok: true, reference, sale }, 201)
})

app.post('/api/sales/:reference/refund', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Blocked.' }, 403)
  const user = await readSession(c)
  if (!user) return c.json({ error: 'Sign in first.' }, 401)
  const reference = c.req.param('reference').trim()
  if (!reference) return c.json({ error: 'Choose the sale to refund.' }, 400)
  const repo = salesRepo(c.env)
  if (!repo) return c.json({ error: 'Sales are not available right now.' }, 503)
  try {
    await repo.markRefunded(reference, new Date().toISOString())
  } catch {
    return c.json({ error: 'The sale could not be refunded. Try again.' }, 503)
  }
  return c.json({ ok: true }, 200, { 'cache-control': 'no-store' })
})

app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404))

// The back office is not served without a session: a bookmark, a typed URL or a
// crawler that reaches /admin or /pos is sent to the sign-in page instead.
const backOffice: { path: string; allow: Role[] }[] = [
  { path: '/admin', allow: ['admin'] },
  { path: '/pos', allow: ['admin', 'cashier'] },
]

app.all('*', async (c) => {
  const path = new URL(c.req.url).pathname
  const gate = backOffice.find((entry) => path === entry.path || path.startsWith(`${entry.path}/`))
  if (gate) {
    const user = await readSession(c)
    if (!user) return c.redirect('/staff', 302)
    if (!gate.allow.includes(user.role)) return c.redirect(homeForRole(user.role), 302)
  }
  // The security headers above change the response headers. The asset binding's
  // own headers cannot be changed, so copy the response with fresh headers.
  const asset = await c.env.ASSETS.fetch(c.req.raw)
  return new Response(asset.body, {
    status: asset.status,
    statusText: asset.statusText,
    headers: new Headers(asset.headers),
  })
})

// Scheduled nudge for abandoned bags. Runs from the Cloudflare cron trigger; it
// is also safe to call by hand for testing.
async function runAbandonedBagNudges(env: Env) {
  const repo = abandonedBagsRepo(env)
  if (!repo) return
  const siteUrl = (env.SITE_URL ?? '').trim() || new URL('https://icepawshub.com').origin
  const olderThan = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  let bags: AbandonedBag[] = []
  try {
    bags = await repo.listUnnotified(olderThan)
  } catch {
    return
  }
  for (const bag of bags) {
    const restoreUrl = `${siteUrl}/?bag=${bag.token}`
    try {
      const { notifyAbandonedBag } = await import('./notifications')
      await notifyAbandonedBag(bag, restoreUrl, env)
      await repo.markNotified(bag.token, new Date().toISOString())
    } catch {
      // Best effort: try the next bag.
    }
  }
}

const worker = Object.assign(app, {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runAbandonedBagNudges(env))
  },
})
export default worker
