import { Check, Printer } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'

import { isCannedFood, lineTotal, pieceNoun, piecePrice } from '../../data/products'
import type { Destination, OrderSummary } from '../../data/orders'
import {
  bankDetails,
  deliveryMethods,
  deliveryZones,
  FREE_SHIPPING_AT,
  orderShipping,
  paymentMethods,
  pickupPoints,
  shippingCost,
  states,
  storeLocation,
  type DeliveryMethod,
  type Fulfilment,
  type PaymentMethod,
} from '../../data/shipping'
import { SocialOrderNote } from '../components/SocialLinks'
import { Button, ButtonLink, Container, inputClass } from '../components/ui'
import { money, useCart } from '../lib/cart'
import { whatsappOrderUrl } from '../lib/whatsapp'
import { cx } from '../lib/cx'

const orderKey = (reference: string) => `ice-paws-hub:order:${reference}`

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={className}>
      <span className="mb-1.5 block text-[13px] font-medium">{label}</span>
      {children}
    </label>
  )
}

function Choice({
  active,
  onClick,
  title,
  note,
  price,
  disabled,
}: {
  active: boolean
  onClick: () => void
  title: string
  note: string
  price?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cx(
        'flex items-start gap-3 rounded-card border p-4 text-left transition-colors',
        active ? 'border-fg bg-surface' : 'border-line-strong hover:border-fg',
        disabled && 'cursor-not-allowed opacity-55 hover:border-line-strong',
      )}
    >
      <span className={cx('round mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border', active ? 'border-fg bg-fg text-bg' : 'border-line-strong')}>
        {active && <Check className="size-3" />}
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-medium">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">{note}</span>
        {price && <span className="mt-1.5 block text-[14px] tabular-nums">{price}</span>}
      </span>
    </button>
  )
}

export function Checkout() {
  const cart = useCart()
  const whatsappUrl = whatsappOrderUrl(cart.items, cart.subtotal)
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [fulfilment, setFulfilment] = useState<Fulfilment>('delivery')
  const [pickup, setPickup] = useState(pickupPoints[0].key)
  const [payment, setPayment] = useState<PaymentMethod>('card')
  const [online, setOnline] = useState<boolean | null>(null)
  const [destination, setDestination] = useState<Destination>({
    name: '',
    address: '',
    city: '',
    region: '',
    postcode: '',
    state: storeLocation.state,
    phone: '',
  })
  const [method, setMethod] = useState<DeliveryMethod>('standard')
  const [zone, setZone] = useState(deliveryZones[0].key)
  const [state, setState] = useState<'idle' | 'sending' | 'error'>('idle')
  const [error, setError] = useState('')
  // Once the order is placed the bag is emptied on purpose: do not bounce to the shop then.
  const placed = useRef(false)

  // Save the bag on the server so a nudge can bring the customer back to finish it.
  useEffect(() => {
    if (placed.current) return
    if (cart.items.length === 0) return
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return
    const handle = setTimeout(() => {
      fetch('/api/bags/abandoned', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          phone: destination.phone,
          items: cart.items.map((i) => ({ slug: i.slug, option: i.option, quantity: i.quantity, name: i.product.name })),
        }),
      }).catch(() => {})
    }, 800)
    return () => clearTimeout(handle)
  }, [email, cart.items, destination.phone])

  // Online payment needs the server's Paystack key and a payment store.
  useEffect(() => {
    let alive = true
    const apply = (ready: boolean) => {
      if (!alive) return
      setOnline(ready)
      if (!ready) setPayment((current) => (current === 'card' ? 'transfer' : current))
    }
    fetch('/api/payments/config')
      .then((response) => (response.ok ? response.json() : null))
      .then((value: unknown) => {
        const body = value && typeof value === 'object' ? (value as { online?: boolean }) : null
        apply(Boolean(body?.online))
      })
      .catch(() => apply(false))
    return () => {
      alive = false
    }
  }, [])

  if (!placed.current && cart.items.length === 0) return <Navigate to="/shop" replace />

  const shipping = orderShipping(cart.subtotal, fulfilment, method, zone)
  const total = cart.subtotal + shipping
  const sellerCount = new Set(cart.items.map((i) => i.product.seller)).size
  const point = pickupPoints.find((p) => p.key === pickup) ?? pickupPoints[0]

  const set = (key: keyof Destination) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setDestination((current) => ({ ...current, [key]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setState('sending')
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email,
          items: cart.items.map((i) => ({ id: i.slug, option: i.option, quantity: i.quantity, product: { name: i.product.name, price: piecePrice(i.product) } })),
          fulfilment,
          deliveryZone: fulfilment === 'delivery' ? zone : undefined,
          shipping: destination,
          pickup,
          method,
          payment,
        }),
      })
      const body = (await response.json()) as {
        reference?: string
        carrier?: string
        tracking?: string
        eta?: string
        shipping?: number
        subtotal?: number
        total?: number
        fulfilment?: Fulfilment
        payment?: PaymentMethod
        authorizationUrl?: string
        error?: string
      }
      if (!response.ok || !body.reference || !body.tracking || !body.eta) throw new Error(body.error ?? 'Something went wrong.')

      const summary: OrderSummary = {
        reference: body.reference,
        email,
        items: cart.items,
        subtotal: body.subtotal ?? cart.subtotal,
        shipping: body.shipping ?? shipping,
        total: body.total ?? total,
        fulfilment: body.fulfilment ?? fulfilment,
        pickup: fulfilment === 'pickup' ? point : undefined,
        method,
        payment: body.payment ?? payment,
        destination,
        carrier: body.carrier ?? 'Ice Paw’s Hub Courier',
        tracking: body.tracking,
        eta: body.eta,
        placedAt: new Date().toISOString(),
      }
      localStorage.setItem(orderKey(summary.reference), JSON.stringify(summary))
      placed.current = true
      cart.clear()
      if (body.authorizationUrl) {
        // Leave the site for Paystack's secure page. The order page checks the payment when the customer returns.
        window.location.assign(body.authorizationUrl)
        return
      }
      navigate(`/order/${summary.reference}`, { state: summary })
    } catch (err) {
      setState('error')
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    }
  }

  return (
    <Container className="pt-10 sm:pt-14">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-[32px] sm:text-[46px] lg:text-[56px]">Checkout</h1>
        <p className="pb-2 text-[13.5px] text-muted">
          {cart.count} {cart.count === 1 ? 'item' : 'items'} from {sellerCount} {sellerCount === 1 ? 'seller' : 'sellers'}
        </p>
      </div>

      <div className="mt-8 grid gap-10 sm:gap-12 lg:grid-cols-[1fr_420px] lg:gap-16 xl:gap-20">
        <form onSubmit={submit} className="flex flex-col gap-10">
          <section>
            <h2 className="text-[16px] font-medium">Contact</h2>
            <Field label="Email" className="mt-4 block">
              <input type="email" required className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
            </Field>
            <p className="mt-2 text-[13px] text-faint">Your confirmation and tracking go here.</p>
          </section>

          <section>
            <h2 className="text-[16px] font-medium">How you'll get it</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Choice
                active={fulfilment === 'delivery'}
                onClick={() => setFulfilment('delivery')}
                title="Deliver to my address"
                note="Courier to your door in 1 to 5 days."
                price={shippingCost(cart.subtotal, method, zone) === 0 ? 'Free' : money(shippingCost(cart.subtotal, method, zone))}
              />
              <Choice active={fulfilment === 'pickup'} onClick={() => setFulfilment('pickup')} title="I'll collect it" note="Pick it up from our shop." price="Free" />
            </div>

            {fulfilment === 'delivery' ? (
              <div className="mt-6">
                <h3 className="text-[14px] font-medium">Delivery address</h3>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <Field label="Full name" className="sm:col-span-2">
                    <input required className={inputClass} value={destination.name} onChange={set('name')} autoComplete="name" placeholder="Sam Reed" />
                  </Field>
                  <Field label="Street address" className="sm:col-span-2">
                    <input required className={inputClass} value={destination.address} onChange={set('address')} autoComplete="street-address" placeholder="14 Allen Avenue" />
                  </Field>
                  <Field label="City">
                    <input required className={inputClass} value={destination.city} onChange={set('city')} autoComplete="address-level2" placeholder="Ikeja" />
                  </Field>
                  <Field label="Area or LGA (optional)">
                    <input className={inputClass} value={destination.region} onChange={set('region')} autoComplete="address-level3" placeholder="Ikeja LGA" />
                  </Field>
                  <Field label="Postcode (optional)">
                    <input className={inputClass} value={destination.postcode} onChange={set('postcode')} autoComplete="postal-code" placeholder="100001" />
                  </Field>
                  <Field label="State">
                    <select required className={inputClass} value={destination.state} onChange={set('state')} autoComplete="address-level1">
                      {states.map((state) => (
                        <option key={state} value={state}>
                          {state}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Phone (for the courier)" className="sm:col-span-2">
                    <input type="tel" className={inputClass} value={destination.phone} onChange={set('phone')} autoComplete="tel" placeholder="Optional" />
                  </Field>
                </div>
              </div>
            ) : (
              <div className="mt-6">
                <h3 className="text-[14px] font-medium">Pickup address</h3>
                <div className="mt-3 flex flex-col gap-3">
                  {pickupPoints.map((option) => (
                    <Choice
                      key={option.key}
                      active={pickup === option.key}
                      onClick={() => setPickup(option.key)}
                      title={option.name}
                      note={`${option.address} · ${option.hours}`}
                    />
                  ))}
                  <Field label="Name on the order">
                    <input required className={inputClass} value={destination.name} onChange={set('name')} autoComplete="name" placeholder="Sam Reed" />
                  </Field>
                  <Field label="Phone (we'll text you when it's ready)">
                    <input type="tel" className={inputClass} value={destination.phone} onChange={set('phone')} autoComplete="tel" placeholder="Optional" />
                  </Field>
                  <p className="text-[13px] text-faint">Collection is free and there is no shipping fee. Bring your reference to the counter.</p>
                </div>
              </div>
            )}
          </section>

          {fulfilment === 'delivery' && (
            <section>
              <h2 className="text-[16px] font-medium">Delivery zone</h2>
              <div className="mt-4">
                <Field label="Where in Lagos?">
                  <select required className={inputClass} value={zone} onChange={(e) => setZone(e.target.value)}>
                    {deliveryZones.map((z) => (
                      <option key={z.key} value={z.key}>
                        {z.label} — {z.home ? 'Free over ' + money(FREE_SHIPPING_AT) + ', else ' + money(z.fee) : money(z.fee)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <h2 className="mt-6 text-[16px] font-medium">Delivery speed</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {deliveryMethods.map((option) => {
                  const cost = shippingCost(cart.subtotal, option.key, zone)
                  return <Choice key={option.key} active={method === option.key} onClick={() => setMethod(option.key)} title={option.label} note={option.blurb} price={cost === 0 ? 'Free' : money(cost)} />
                })}
              </div>
              <p className="mt-3 text-[13px] text-faint">
Standard shipping is free in Gbada on orders of {money(FREE_SHIPPING_AT)} or more. Express adds a surcharge.
              </p>
            </section>
          )}

          <section>
            <h2 className="text-[16px] font-medium">Payment</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {paymentMethods.map((option) => {
                const off = option.key === 'card' && online === false
                return (
                  <Choice
                    key={option.key}
                    active={payment === option.key}
                    onClick={() => setPayment(option.key)}
                    title={option.label}
                    note={off ? 'Online payment is not switched on yet.' : option.blurb}
                    disabled={off}
                  />
                )
              })}
            </div>

            {payment === 'card' ? (
              <p className="mt-4 rounded-card border border-line bg-surface p-4 text-[13.5px] leading-relaxed text-muted">
                Pay {money(total)} in Naira on Paystack’s secure page with card, bank or USSD. You come back here after paying to see the order and its payment status. If you close the payment page, you can pay again from the order page.
              </p>
            ) : (
              <p className="mt-4 rounded-card border border-line bg-surface p-4 text-[13.5px] leading-relaxed text-muted">
                Transfer to {bankDetails.accountName} at {bankDetails.bank}, account number {bankDetails.accountNumber}. Use your order reference as the payment reference — the details are repeated on your invoice.
              </p>
            )}
          </section>

          <p className="rounded-card border border-line bg-surface p-5 text-[14px] leading-relaxed text-muted">
            Online payments are handled by Paystack and charged in Naira. Bank transfer orders are packed once the money clears.
          </p>
          {state === 'error' && <p className="text-[14px] text-accent">{error}</p>}
          <Button type="submit" size="lg" loading={state === 'sending'} className="w-full sm:w-auto">
            {payment === 'card' ? `Pay ${money(total)} online` : `Place order · ${money(total)}`}
          </Button>
        </form>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-card border border-line bg-surface p-6">
            <h2 className="text-[16px] font-medium">Your bill</h2>
            <ul className="mt-4 divide-y divide-line">
              {cart.items.map((item) => (
                <li key={`${item.slug}-${item.option ?? ''}`} className="flex items-center gap-4 py-3">
                  <span className="image-frame relative size-16 shrink-0 rounded-[14px]">
                    <img src={item.product.image} alt="" className="size-full object-cover" />
                    <span className="round absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-fg px-1.5 text-[11px] font-semibold tabular-nums text-bg">{item.quantity}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{item.product.name}</span>
                    {isCannedFood(item.product) && (
                      <span className="block text-[12.5px] text-muted tabular-nums">
                        {item.quantity} × {money(piecePrice(item.product))} per {pieceNoun(item.product)}
                      </span>
                    )}
                    {item.option && <span className="block text-[13px] text-muted">{item.option}</span>}
                  </span>
                  <span className="tabular-nums">{money(lineTotal(item.product, item.quantity))}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 flex flex-col gap-2 border-t border-line pt-4 text-[14.5px]">
              <div className="flex justify-between">
                <dt className="text-muted">Subtotal</dt>
                <dd className="tabular-nums">{money(cart.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">{fulfilment === 'pickup' ? 'Collection' : `Shipping · ${method === 'express' ? 'Express' : 'Standard'}`}</dt>
                <dd className="tabular-nums">{shipping === 0 ? 'Free' : money(shipping)}</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-3 text-[16px] font-medium">
                <dt>Total</dt>
                <dd className="tabular-nums">{money(total)}</dd>
              </div>
            </dl>
            <p className="mt-4 text-[12.5px] leading-relaxed text-faint">
              {fulfilment === 'pickup' ? `Collect from ${point.name}, ${point.address}.` : 'All prices are in Naira.'}
            </p>
          </div>
          <SocialOrderNote className="mt-4" />
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-[11px] border border-line-strong text-[14px] transition-colors hover:border-fg"
            >
              Order this bag on WhatsApp
            </a>
          )}
        </aside>
      </div>
    </Container>
  )
}

const formatEta = (iso: string | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', month: 'long', day: 'numeric' }) : '3 to 5 business days'

const formatDate = (iso: string | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''

export function OrderConfirmed() {
  const location = useLocation()
  const navigate = useNavigate()
  const reference = location.pathname.split('/').filter(Boolean).pop() ?? ''
  const state = location.state as OrderSummary | null
  const [order, setOrder] = useState<OrderSummary | null>(() => {
    if (state) return state
    try {
      const raw = localStorage.getItem(orderKey(reference))
      return raw ? (JSON.parse(raw) as OrderSummary) : null
    } catch {
      return null
    }
  })

  // An order placed on another device is not in this browser's storage. Fetch it
  // from the server so the customer can still see it by reference.
  useEffect(() => {
    if (order || !reference) return
    let alive = true
    fetch(`/api/orders/${encodeURIComponent(reference)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((value: unknown) => {
        if (!alive) return
        if (value && typeof value === 'object') setOrder(value as OrderSummary)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [order, reference])

  // Online payments are checked on the server, which asks Paystack.
  const [payStatus, setPayStatus] = useState<'checking' | 'paid' | 'pending' | 'failed' | 'unavailable' | 'none'>(order?.payment === 'card' ? 'checking' : 'none')
  const [paying, setPaying] = useState(false)
  const [payError, setPayError] = useState('')
  const [lookupRef, setLookupRef] = useState(reference)
  const [lookupEmail, setLookupEmail] = useState('')
  const [looking, setLooking] = useState(false)
  const [lookupError, setLookupError] = useState('')
  const onlineRef = order?.payment === 'card' ? order.reference : ''

  useEffect(() => {
    if (!onlineRef) return
    let alive = true
    fetch(`/api/payments/verify?reference=${encodeURIComponent(onlineRef)}`)
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as { status?: string } | null
        if (!alive) return
        const status = body?.status
        if (status === 'paid' || status === 'pending' || status === 'failed') setPayStatus(status)
        else if (status === 'unknown') setPayStatus('none')
        else setPayStatus('unavailable')
      })
      .catch(() => {
        if (alive) setPayStatus('unavailable')
      })
    return () => {
      alive = false
    }
  }, [onlineRef])

  async function lookup(e: FormEvent) {
    e.preventDefault()
    const ref = lookupRef.trim()
    const email = lookupEmail.trim()
    if (!ref || !email) {
      setLookupError('Enter the order reference and the email used for the order.')
      return
    }
    setLooking(true)
    setLookupError('')
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(ref)}?email=${encodeURIComponent(email)}`)
      const body = (await response.json().catch(() => null)) as OrderSummary | { error?: string } | null
      if (!response.ok || !body || (body as { error?: string }).error) {
        throw new Error((body as { error?: string })?.error ?? 'We could not find that order.')
      }
      setOrder(body as OrderSummary)
      if (ref !== reference) navigate(`/order/${ref}`, { replace: true })
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'We could not find that order.')
    } finally {
      setLooking(false)
    }
  }

  async function payNow() {
    if (!order) return
    setPaying(true)
    setPayError('')
    try {
      const response = await fetch('/api/payments/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reference: order.reference }),
      })
      const body = (await response.json().catch(() => null)) as { authorizationUrl?: string; paid?: boolean; error?: string } | null
      if (body?.paid) {
        setPayStatus('paid')
        setPaying(false)
        return
      }
      if (!response.ok || !body?.authorizationUrl) throw new Error(body?.error ?? 'Could not start the payment. Try again.')
      window.location.assign(body.authorizationUrl)
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Could not start the payment. Try again.')
      setPaying(false)
    }
  }

  const collecting = order?.fulfilment === 'pickup'
  const statusRank: Record<string, number> = { pending: 0, paid: 1, packed: 2, shipped: 3, delivered: 3, cancelled: 0 }
  const currentStep = statusRank[String(order?.status ?? 'pending')] ?? 0
  const steps = collecting
    ? [
        { label: 'Order received', note: 'A pet care specialist is reviewing it.' },
        { label: 'Packed by hand', note: 'Collected from each shop and checked.' },
        { label: 'Ready to collect', note: `At ${order?.pickup?.name ?? 'your pickup point'} — bring your reference.` },
        { label: 'Collected', note: 'Handed over at the counter.' },
      ]
    : [
        { label: 'Order received', note: 'A pet care specialist is reviewing it.' },
        { label: 'Packed by hand', note: 'Collected from each shop and checked.' },
        { label: 'On its way', note: `Tracking ${order?.tracking ?? 'sent by email'} with the courier.` },
        { label: 'Delivered', note: 'Left with the recipient at your destination.' },
      ]

  return (
    <Container className="pt-16 sm:pt-24">
      <div className="mx-auto max-w-2xl">
        <div className="text-center">
          <span className="round mx-auto grid size-14 place-items-center rounded-full bg-fg text-bg">
            <Check className="size-6" />
          </span>
          <h1 className="font-display mt-6 text-[32px] leading-[1.05] sm:text-[46px] lg:text-[56px]">Order received</h1>
          <p className="mt-4 text-[16px] leading-relaxed text-muted">
            {order ? (
              <>
                Thanks, {order.destination.name.split(' ')[0]}. Your reference is <span className="font-medium text-fg">{order.reference}</span>.
              </>
            ) : (
              <>Enter your order reference and the email used for the order to open the invoice on any device.</>
            )}
          </p>
        </div>

        {!order && (
          <form onSubmit={lookup} className="mt-8 rounded-card border border-line bg-surface p-6">
            <Field label="Order reference">
              <input required className={inputClass} value={lookupRef} onChange={(e) => setLookupRef(e.target.value)} placeholder="PP-ABC123" />
            </Field>
            <Field label="Email used for the order" className="mt-4 block">
              <input type="email" required className={inputClass} value={lookupEmail} onChange={(e) => setLookupEmail(e.target.value)} placeholder="you@example.com" />
            </Field>
            {lookupError && <p className="mt-4 text-[14px] text-accent">{lookupError}</p>}
            <Button type="submit" className="mt-4" loading={looking}>
              Open invoice
            </Button>
          </form>
        )}

        {order?.payment === 'card' && (
          <div className="mt-8 rounded-card border border-line bg-surface p-5 text-center">
            {payStatus === 'checking' && <p className="text-[14px] text-muted">Checking your payment with Paystack…</p>}
            {payStatus === 'paid' && <p className="text-[15px] font-medium">Payment received · {money(order.total)}</p>}
            {(payStatus === 'pending' || payStatus === 'failed') && (
              <>
                <p className="text-[15px] font-medium">{payStatus === 'failed' ? 'The last payment did not go through' : 'Payment not complete yet'}</p>
                <p className="mt-1 text-[13.5px] leading-relaxed text-muted">
                  Pay {money(order.total)} in Naira with Paystack to finish this order. We pack it once the payment goes through.
                </p>
                <Button type="button" className="mt-4" loading={paying} onClick={payNow}>
                  Pay now · {money(order.total)}
                </Button>
              </>
            )}
            {(payStatus === 'unavailable' || payStatus === 'none') && (
              <p className="text-[13.5px] leading-relaxed text-muted">
                We could not find an online payment for this order. If you paid, write to us and quote {order.reference}.
              </p>
            )}
            {payError && <p className="mt-3 text-[13.5px] text-accent">{payError}</p>}
          </div>
        )}

        {order && (
          <>
            <div className="mt-10 grid gap-3 sm:grid-cols-2">
              <div className="rounded-card border border-line bg-surface p-5">
                <p className="text-[12.5px] uppercase tracking-wide text-faint">{collecting ? 'Collect from' : 'Delivering to'}</p>
                {collecting ? (
                  <>
                    <p className="mt-2 text-[15px] font-medium">{order.pickup?.name ?? 'Your pickup point'}</p>
                    <p className="mt-1 text-[14px] leading-relaxed text-muted">{order.pickup?.address}</p>
                  </>
                ) : (
                  <>
                    <p className="mt-2 text-[15px] font-medium">{order.destination.name}</p>
                    <p className="mt-1 text-[14px] leading-relaxed text-muted">
                      {order.destination.address}
                      <br />
                      {order.destination.city}
                      {order.destination.region ? `, ${order.destination.region}` : ''}
                      {order.destination.postcode ? ` ${order.destination.postcode}` : ''}
                      <br />
                      {order.destination.state}, {storeLocation.country}
                    </p>
                  </>
                )}
              </div>
              <div className="rounded-card border border-line bg-surface p-5">
                <p className="text-[12.5px] uppercase tracking-wide text-faint">{collecting ? 'Collection' : 'Delivery'}</p>
                <p className="mt-2 text-[15px] font-medium">
                  {collecting ? 'Ready for collection ' : `${order.method === 'express' ? 'Express' : 'Standard'} · `}
                  {formatEta(order.eta)}
                </p>
                <p className="mt-1 text-[14px] leading-relaxed text-muted">
                  {collecting ? (
                    'No shipping fee. Bring this reference to the counter.'
                  ) : (
                    <>
                      {order.carrier}
                      <br />
                      Tracking {order.tracking}
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="mt-8 rounded-card border border-line bg-surface p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[16px] font-medium">What happens next</h2>
                {order && (
                  <span className="rounded-full bg-surface-2 px-3 py-1 text-[12px] font-medium capitalize text-fg">
                    {String(order.status ?? 'pending')}
                  </span>
                )}
              </div>
              <ol className="mt-5 flex flex-col gap-5">
                {steps.map((step, i) => (
                  <li key={step.label} className="flex gap-4">
                    <span className="relative flex flex-col items-center">
                      <span className={cx('round grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold', i <= currentStep ? 'border-fg bg-fg text-bg' : 'border-line-strong text-faint')}>
                        {i <= currentStep ? <Check className="size-3" /> : i + 1}
                      </span>
                      {i < steps.length - 1 && <span className="mt-1 w-px flex-1 bg-line" />}
                    </span>
                    <span className="pb-1">
                      <span className={cx('block text-[14.5px] font-medium', i <= currentStep ? 'text-fg' : 'text-muted')}>{step.label}</span>
                      <span className="mt-0.5 block text-[13.5px] leading-relaxed text-muted">{step.note}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            {order?.rider && (
              <div className="mt-8 rounded-card border border-line bg-surface p-6">
                <h2 className="text-[16px] font-medium">Rider tracking</h2>
                <p className="mt-2 text-[14.5px] font-medium">{order.rider.name}</p>
                {order.rider.phone && <p className="mt-1 text-[13.5px] text-muted">{order.rider.phone}</p>}
                {order.rider.trackingUrl && (
                  <a href={order.rider.trackingUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-[13.5px] text-accent underline-offset-4 hover:underline">
                    Track your rider
                  </a>
                )}
              </div>
            )}

            <div className="mt-8 rounded-card border border-line bg-surface p-6">
              <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
                <div>
                  <h2 className="text-[16px] font-medium">Invoice</h2>
                  <p className="mt-1 text-[13px] text-muted">
                    {order.reference}
                    {order.placedAt ? ` · ${formatDate(order.placedAt)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[11px] border border-line-strong px-3 text-[13.5px] transition-colors hover:border-fg"
                >
                  <Printer className="size-3.5" />
                  Print
                </button>
              </div>

              <ul className="mt-4 flex flex-col gap-2">
                {order.items.map((item) => (
                  <li key={`${item.slug}-${item.option ?? ''}`} className="flex justify-between gap-4 text-[14px]">
                    <span className="min-w-0">
                      <span className="block truncate">{item.product.name}</span>
                      <span className="block text-[12.5px] text-muted">
                        {item.quantity} × {money(piecePrice(item.product))}
                        {isCannedFood(item.product) ? ` per ${pieceNoun(item.product)}` : ''}
                        {item.option ? ` · ${item.option}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums">{money(lineTotal(item.product, item.quantity))}</span>
                  </li>
                ))}
              </ul>

              <dl className="mt-4 flex flex-col gap-2 border-t border-line pt-4 text-[14.5px]">
                <div className="flex justify-between">
                  <dt className="text-muted">Order method</dt>
                  <dd>Online order</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Subtotal</dt>
                  <dd className="tabular-nums">{money(order.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">{collecting ? 'Collection' : 'Shipping'}</dt>
                  <dd className="tabular-nums">{order.shipping === 0 ? 'Free' : money(order.shipping)}</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-3 text-[16px] font-medium">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{money(order.total)}</dd>
                </div>
              </dl>

              <p className="mt-4 border-t border-line pt-4 text-[13.5px] leading-relaxed text-muted">
                {order.payment === 'transfer' ? (
                  <>
                    Pay by bank transfer: {money(order.total)} to {bankDetails.accountName}, {bankDetails.bank}, account number {bankDetails.accountNumber}, using{' '}
                    {order.reference} as the reference. We pack the order once it clears.
                  </>
                ) : payStatus === 'paid' ? (
                  <>Paid online with Paystack in Naira: {money(order.total)} received.</>
                ) : (
                  <>Not paid yet. Use Pay now on this page to pay {money(order.total)} in Naira with Paystack.</>
                )}
              </p>
            </div>

            <p className="mt-6 text-center text-[13px] leading-relaxed text-faint">
              Online payments go through Paystack in Naira. Bank transfer orders are confirmed by the shop.
            </p>
          </>
        )}

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink to="/shop">Continue shopping</ButtonLink>
          <ButtonLink to="/marketplace" variant="secondary">
            Back to the shops
          </ButtonLink>
        </div>
        <p className="mt-10 text-center text-[13px] text-faint">
          Questions about this order? <Link to="/about" className="underline underline-offset-4">Write to us</Link> and quote {reference || 'your reference'}.
        </p>
      </div>
    </Container>
  )
}
