import { ArrowUpRight, ExternalLink, LayoutDashboard, LogOut, ReceiptText, ShieldCheck, Store } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { brandStores, departments, sellerBySlug, shops } from '../../data/products'
import type { Enquiry } from '../../worker/enquiries'
import type { OrderSummary } from '../../data/orders'
import { roleLabel } from '../../data/staff'
import { Button, Container } from '../components/ui'
import { ProductAdmin } from '../components/ProductAdmin'
import { SearchBar } from '../components/SearchBar'
import { useCatalogue } from '../lib/catalogue'
import { money } from '../lib/cart'
import { formatStamp, takings, useSales, type Sale } from '../lib/records'
import { useSession } from '../lib/session'

export function Admin() {
  const { user, signOut } = useSession()
  const { products, stock } = useCatalogue()
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [enquiries, setEnquiries] = useState<Enquiry[]>([])
  const localSales = useSales()
  const [serverSales, setServerSales] = useState<Sale[] | null>(null)
  const sales = serverSales ?? localSales
  useEffect(() => {
    let alive = true
    fetch('/api/orders')
      .then((response) => (response.ok ? response.json() : null))
      .then((value: unknown) => {
        if (!alive) return
        const body = value && typeof value === 'object' ? (value as { orders?: unknown }) : null
        setOrders(Array.isArray(body?.orders) ? (body!.orders as OrderSummary[]) : [])
      })
      .catch(() => {})
    fetch('/api/enquiries')
      .then((response) => (response.ok ? response.json() : null))
      .then((value: unknown) => {
        if (!alive) return
        const body = value && typeof value === 'object' ? (value as { enquiries?: unknown }) : null
        setEnquiries(Array.isArray(body?.enquiries) ? (body!.enquiries as Enquiry[]) : [])
      })
      .catch(() => {})
    fetch('/api/sales')
      .then((response) => (response.ok ? response.json() : null))
      .then((value: unknown) => {
        if (!alive) return
        const body = value && typeof value === 'object' ? (value as { sales?: unknown }) : null
        if (Array.isArray(body?.sales)) setServerSales(body!.sales as Sale[])
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  const [query, setQuery] = useState('')
  const [range, setRange] = useState<'all' | '7' | '30'>('all')

  const filteredOrders = useMemo(() => {
    const cutoff = range === 'all' ? null : Date.now() - Number(range) * 24 * 60 * 60 * 1000
    return orders.filter((order) => cutoff === null || Date.parse(order.placedAt) >= cutoff)
  }, [orders, range])
  const filteredSales = useMemo(() => {
    const cutoff = range === 'all' ? null : Date.now() - Number(range) * 24 * 60 * 60 * 1000
    return sales.filter((sale) => cutoff === null || Date.parse(sale.at) >= cutoff)
  }, [sales, range])

  const bestSellers = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>()
    for (const order of filteredOrders) {
      for (const item of order.items) {
        const prev = map.get(item.slug) ?? { name: item.product.name, qty: 0, revenue: 0 }
        prev.qty += item.quantity
        prev.revenue += item.product.price * item.quantity
        map.set(item.slug, prev)
      }
    }
    for (const sale of filteredSales) {
      if (sale.refunded) continue
      for (const line of sale.lines) {
        const prev = map.get(line.slug) ?? { name: line.name, qty: 0, revenue: 0 }
        prev.qty += line.quantity
        prev.revenue += line.price * line.quantity
        map.set(line.slug, prev)
      }
    }
    return [...map.entries()]
      .map(([slug, value]) => ({ slug, ...value }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5)
  }, [filteredOrders, filteredSales])

  const peakDays = useMemo(() => {
    const map = new Map<string, { orders: number; sales: number; revenue: number }>()
    for (const order of filteredOrders) {
      const day = (order.placedAt ?? '').slice(0, 10)
      if (!day) continue
      const prev = map.get(day) ?? { orders: 0, sales: 0, revenue: 0 }
      prev.orders += 1
      prev.revenue += order.total
      map.set(day, prev)
    }
    for (const sale of filteredSales) {
      if (sale.refunded) continue
      const day = (sale.at ?? '').slice(0, 10)
      if (!day) continue
      const prev = map.get(day) ?? { orders: 0, sales: 0, revenue: 0 }
      prev.sales += 1
      prev.revenue += sale.total
      map.set(day, prev)
    }
    return [...map.entries()]
      .map(([day, value]) => ({ day, ...value }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
  }, [filteredOrders, filteredSales])

  const analyticsRevenue = filteredOrders.reduce((sum, order) => sum + order.total, 0) + filteredSales.filter((sale) => !sale.refunded).reduce((sum, sale) => sum + sale.total, 0)

  const needle = query.trim().toLowerCase()
  const catalogue = needle
    ? products.filter((product) =>
        `${product.name} ${sellerBySlug(product.seller)?.name ?? ''} ${departments.find((d) => d.key === product.department)?.label ?? ''}`
          .toLowerCase()
          .includes(needle),
      )
    : products

  const lowStock = products
    .filter((product) => {
      const count = stock[product.slug] ?? 0
      return count >= 1 && count <= 5
    })
    .sort((a, b) => (stock[a.slug] ?? 0) - (stock[b.slug] ?? 0))
  const ordersTaken = orders.reduce((sum, order) => sum + order.total, 0)
  const tillTaken = takings(sales)
  const itemsSold = sales.reduce((sum, sale) => sum + sale.lines.reduce((n, line) => n + line.quantity, 0), 0)

  const stats = [
    { label: 'Online orders', value: String(orders.length), note: `${money(ordersTaken)} taken` },
    { label: 'Till sales', value: String(sales.length), note: `${money(tillTaken)} taken` },
    { label: 'Items rung up', value: String(itemsSold), note: 'at the till, this browser' },
    { label: 'Catalogue', value: String(products.length), note: `${shops.length} shops · ${brandStores.length} brands` },
  ]

  return (
    <div className="min-h-dvh bg-bg">
      <header className="border-b border-line">
        <Container className="flex h-16 items-center justify-between gap-2 sm:gap-4">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span className="grid size-9 place-items-center rounded-[11px] bg-fg text-bg">
              <LayoutDashboard className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-[18px] leading-none sm:text-[20px]">Admin desk</p>
              <p className="mt-0.5 truncate text-[11.5px] text-muted sm:text-[12px]">
                {user?.name} · {user ? roleLabel[user.role] : ''}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <SearchBar className="hidden md:flex" value={query} onChange={setQuery} onSearch={setQuery} placeholder="Search catalogue…" />
            <Link to="/" className="inline-flex h-9 items-center gap-1.5 rounded-[11px] border border-line-strong px-3 text-[13px] transition-colors hover:border-fg">
              <Store className="size-3.5" />
              <span className="hidden sm:inline">Storefront</span>
            </Link>
            <Link to="/pos" aria-label="Open the till" className="inline-flex h-9 items-center gap-1.5 rounded-[11px] bg-fg px-2.5 text-[13px] text-bg transition-colors hover:bg-[#33302b] sm:px-3">
              <ReceiptText className="size-3.5" />
              <span className="hidden sm:inline">Open the till</span>
            </Link>
            <button type="button" onClick={signOut} aria-label="Sign out" className="grid size-9 place-items-center rounded-[11px] text-muted transition-colors hover:bg-surface-2 hover:text-fg">
              <LogOut className="size-4" />
            </button>
          </div>
        </Container>
        <Container className="pb-3 md:hidden">
          <SearchBar className="w-full" value={query} onChange={setQuery} onSearch={setQuery} placeholder="Search catalogue…" />
        </Container>
      </header>

      <Container className="py-8 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[14px] text-muted">Back end</p>
            <h1 className="font-display mt-2 text-[30px] leading-[1.02] sm:text-[42px] lg:text-[52px]">The shop, at a glance</h1>
          </div>
          <p className="max-w-sm text-[13.5px] leading-relaxed text-muted">
            Both halves in one place: this desk runs the shop and the storefront customers use, and the till is one click away for counter sales.
          </p>
        </div>

        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat) => (
            <li key={stat.label} className="rounded-card border border-line bg-surface p-5">
              <p className="text-[13px] text-muted">{stat.label}</p>
              <p className="font-display mt-2 text-[38px] leading-none tabular-nums">{stat.value}</p>
              <p className="mt-2 text-[12.5px] text-faint">{stat.note}</p>
            </li>
          ))}
        </ul>

        <section className="mt-10 rounded-card border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 className="text-[16px] font-medium">Analytics</h2>
              <p className="mt-1 text-[12.5px] text-muted">Best sellers, peak days and revenue from online orders and till sales.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[12.5px] text-muted">Revenue: {money(analyticsRevenue)}</span>
              <select
                value={range}
                onChange={(event) => setRange(event.target.value as 'all' | '7' | '30')}
                className="rounded-[11px] border border-line bg-surface px-3 py-1.5 text-[13px]"
              >
                <option value="all">All time</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
              </select>
            </div>
          </div>
          <div className="grid gap-0 lg:grid-cols-2">
            <div className="border-b border-line p-5 lg:border-b-0 lg:border-r">
              <h3 className="text-[13px] font-medium uppercase tracking-wide text-faint">Best sellers</h3>
              {bestSellers.length === 0 ? (
                <p className="mt-3 text-[14px] text-muted">No sales in this period yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-line">
                  {bestSellers.map((item) => (
                    <li key={item.slug} className="flex items-center justify-between py-2 text-[13px]">
                      <span className="truncate">{item.name}</span>
                      <span className="tabular-nums text-muted">{item.qty} sold · {money(item.revenue)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="p-5">
              <h3 className="text-[13px] font-medium uppercase tracking-wide text-faint">Peak days</h3>
              {peakDays.length === 0 ? (
                <p className="mt-3 text-[14px] text-muted">No sales in this period yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-line">
                  {peakDays.map((day) => (
                    <li key={day.day} className="flex items-center justify-between py-2 text-[13px]">
                      <span className="tabular-nums">{new Date(day.day).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                      <span className="tabular-nums text-muted">{day.orders} orders · {day.sales} till · {money(day.revenue)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        {lowStock.length > 0 && (
          <section className="mt-10 rounded-card border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="text-[16px] font-medium">Low stock alerts</h2>
              <span className="text-[12.5px] text-muted">{lowStock.length} items running low</span>
            </div>
            <ul className="divide-y divide-line">
              {lowStock.slice(0, 10).map((product) => (
                <li key={product.slug} className="flex items-center justify-between px-5 py-3 text-[13px]">
                  <span className="truncate">{product.name}</span>
                  <span className="tabular-nums text-muted">{stock[product.slug] ?? 0} left</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-10">
          <ProductAdmin />
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          <section className="min-w-0 rounded-card border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="text-[16px] font-medium">Online orders</h2>
              <span className="text-[12.5px] text-muted">{orders.length} on the server</span>
            </div>
            {orders.length === 0 ? (
              <p className="px-5 py-8 text-[14px] text-muted">No storefront orders yet. Check out on the shop and the order lands here and on the till.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-[13px]">
                  <thead className="text-[12px] uppercase tracking-wide text-faint">
                    <tr>
                      <th className="px-5 py-3 font-medium">Reference</th>
                      <th className="px-2 py-3 font-medium">Customer</th>
                      <th className="px-2 py-3 font-medium">Method</th>
                      <th className="px-2 py-3 font-medium">Paid</th>
                      <th className="px-2 py-3 font-medium">Status</th>
                      <th className="px-2 py-3 font-medium">Rider</th>
                      <th className="px-5 py-3 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {orders.slice(0, 8).map((order) => (
                      <tr key={order.reference}>
                        <td className="px-5 py-3 tabular-nums">
                          <Link to={`/order/${order.reference}`} className="inline-flex items-center gap-1 underline-offset-4 hover:underline">
                            {order.reference}
                            <ExternalLink className="size-3 text-faint" />
                          </Link>
                          <span className="mt-0.5 block text-[11.5px] text-faint">{formatStamp(order.placedAt)}</span>
                        </td>
                        <td className="max-w-[140px] truncate px-2 py-3">{order.destination?.name ?? order.email}</td>
                        <td className="px-2 py-3 capitalize">{order.fulfilment === 'pickup' ? 'collection' : order.method ?? 'delivery'}</td>
                        <td className="px-2 py-3 capitalize">{order.payment === 'transfer' ? 'transfer' : 'online'}</td>
                        <td className="px-2 py-3">
                          <select
                            className="rounded-[8px] border border-line bg-surface px-2 py-1 text-[12px]"
                            value={order.status ?? 'pending'}
                            onChange={async (e) => {
                              const status = e.target.value
                              try {
                                const response = await fetch(`/api/orders/${encodeURIComponent(order.reference)}/status`, {
                                  method: 'POST',
                                  headers: { 'content-type': 'application/json' },
                                  body: JSON.stringify({ status }),
                                })
                                if (response.ok) {
                                  setOrders((prev) => prev.map((o) => (o.reference === order.reference ? { ...o, status: status as OrderSummary['status'] } : o)))
                                }
                              } catch {
                                // Best effort.
                              }
                            }}
                          >
                            <option value="pending">pending</option>
                            <option value="paid">paid</option>
                            <option value="packed">packed</option>
                            <option value="shipped">shipped</option>
                            <option value="delivered">delivered</option>
                            <option value="cancelled">cancelled</option>
                          </select>
                        </td>
                        <td className="px-2 py-3">
                          <button
                            type="button"
                            className="text-[12px] text-muted underline-offset-4 hover:text-fg hover:underline"
                            onClick={async () => {
                              const name = window.prompt('Rider name', order.rider?.name ?? '')
                              if (name === null) return
                              const phone = window.prompt('Rider phone', order.rider?.phone ?? '') ?? ''
                              const trackingUrl = window.prompt('Tracking URL', order.rider?.trackingUrl ?? '') ?? ''
                              try {
                                const response = await fetch(`/api/orders/${encodeURIComponent(order.reference)}/rider`, {
                                  method: 'POST',
                                  headers: { 'content-type': 'application/json' },
                                  body: JSON.stringify({ name, phone, trackingUrl }),
                                })
                                if (response.ok) {
                                  const body = (await response.json()) as { order?: OrderSummary }
                                  if (body?.order) setOrders((prev) => prev.map((o) => (o.reference === order.reference ? (body.order as OrderSummary) : o)))
                                }
                              } catch {
                                // Best effort.
                              }
                            }}
                          >
                            {order.rider ? 'Edit courier' : 'Add courier'}
                          </button>
                        </td>
                        <td className="px-5 py-3 text-right tabular-nums">{money(order.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="min-w-0 rounded-card border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="text-[16px] font-medium">Till sales</h2>
              <Link to="/pos" className="inline-flex items-center gap-1 text-[12.5px] text-muted hover:text-fg">
                Open till
                <ArrowUpRight className="size-3" />
              </Link>
            </div>
            {sales.length === 0 ? (
              <p className="px-5 py-8 text-[14px] text-muted">No counter sales yet. Ring one up on the till and it shows here with the cashier’s name.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-[13px]">
                  <thead className="text-[12px] uppercase tracking-wide text-faint">
                    <tr>
                      <th className="px-5 py-3 font-medium">Receipt</th>
                      <th className="px-2 py-3 font-medium">Cashier</th>
                      <th className="px-2 py-3 font-medium">Paid</th>
                      <th className="px-5 py-3 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {sales.slice(0, 8).map((sale) => (
                      <tr key={sale.reference}>
                        <td className="px-5 py-3 tabular-nums">
                          {sale.reference}
                          <span className="mt-0.5 block text-[11.5px] text-faint">{formatStamp(sale.at)}</span>
                        </td>
                        <td className="px-2 py-3">{sale.cashier}</td>
                        <td className="px-2 py-3 capitalize">{sale.payment}</td>
                        <td className="px-5 py-3 text-right tabular-nums">{money(sale.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <section className="mt-6 rounded-card border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 className="text-[16px] font-medium">Boarding &amp; grooming enquiries</h2>
            <span className="text-[12.5px] text-muted">{enquiries.length} on the server</span>
          </div>
          {enquiries.length === 0 ? (
            <p className="px-5 py-8 text-[14px] text-muted">No enquiries yet. Enquiries sent from the boarding &amp; grooming page land here.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-[13px]">
                <thead className="text-[12px] uppercase tracking-wide text-faint">
                  <tr>
                    <th className="px-5 py-3 font-medium">Reference</th>
                    <th className="px-2 py-3 font-medium">Customer</th>
                    <th className="px-2 py-3 font-medium">Pet</th>
                    <th className="px-2 py-3 font-medium">Service</th>
                    <th className="px-2 py-3 font-medium">Dates</th>
                    <th className="px-5 py-3 font-medium">Contact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {enquiries.slice(0, 8).map((enquiry) => (
                    <tr key={enquiry.reference}>
                      <td className="px-5 py-3 tabular-nums">
                        {enquiry.reference}
                        <span className="mt-0.5 block text-[11.5px] text-faint">{formatStamp(enquiry.createdAt)}</span>
                      </td>
                      <td className="px-2 py-3">{enquiry.name}</td>
                      <td className="px-2 py-3">{enquiry.petName} ({enquiry.petType})</td>
                      <td className="px-2 py-3">{enquiry.serviceName}</td>
                      <td className="px-2 py-3 tabular-nums">
                        {enquiry.startDate || '—'}{enquiry.endDate ? ` → ${enquiry.endDate}` : ''}
                      </td>
                      <td className="px-5 py-3">
                        <a className="underline-offset-4 hover:underline" href={`mailto:${enquiry.email}`}>{enquiry.email}</a>
                        {enquiry.phone && <span className="mt-0.5 block text-[11.5px] text-faint">{enquiry.phone}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="mt-6 rounded-card border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 className="text-[16px] font-medium">Catalogue</h2>
            <p className="text-[12.5px] text-muted">
              {needle ? `${catalogue.length} of ${products.length} products match “${query.trim()}”` : 'Prices are set in the catalogue; the till and the storefront read the same list.'}
            </p>
          </div>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="sticky top-0 bg-surface text-[12px] uppercase tracking-wide text-faint">
                <tr>
                  <th className="px-5 py-3 font-medium">Product</th>
                  <th className="px-2 py-3 font-medium">Brand</th>
                  <th className="px-2 py-3 font-medium">Shelf</th>
                  <th className="px-5 py-3 text-right font-medium">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {catalogue.map((product) => (
                  <tr key={product.slug}>
                    <td className="px-5 py-2.5">
                      <span className="flex items-center gap-2.5">
                        <span className="image-frame size-8 shrink-0 rounded-[8px]">
                          <img src={product.image} alt="" className="size-full object-cover" loading="lazy" />
                        </span>
                        <span className="max-w-[220px] truncate">{product.name}</span>
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-muted">{sellerBySlug(product.seller)?.name}</td>
                    <td className="px-2 py-2.5 text-muted">{departments.find((d) => d.key === product.department)?.label}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums">{money(product.price)}</td>
                  </tr>
                ))}
                {catalogue.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-[14px] text-muted">
                      No product matches “{query.trim()}”. Try a brand or a shelf name.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <StaffPanel />
      </Container>
    </div>
  )
}

/**
 * Who is signed in, and how the back office stays shut. Access is decided by the
 * Worker: passcodes are server secrets and the session is an HttpOnly cookie, so
 * nothing on this page could be copied to get in.
 */
export function StaffPanel() {
  const { user, signOut } = useSession()

  return (
    <section className="mt-6 rounded-card border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 text-[16px] font-medium">
            <ShieldCheck className="size-4" />
            Access
          </h2>
          <p className="mt-1 text-[12.5px] text-muted">
            The admin desk and the till open only for a passcode the server accepts. Admins get both; cashiers get the till.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={signOut}>
          Sign out
        </Button>
      </div>

      <dl className="grid gap-4 p-5 sm:grid-cols-3">
        <div>
          <dt className="text-[12.5px] text-muted">Signed in as</dt>
          <dd className="mt-1 text-[14px] font-medium">{user?.name ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-[12.5px] text-muted">Email</dt>
          <dd className="mt-1 text-[14px]">{user?.email ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-[12.5px] text-muted">Role</dt>
          <dd className="mt-1 text-[14px]">{user ? roleLabel[user.role] : '—'}</dd>
        </div>
      </dl>

      <p className="border-t border-line px-5 py-3 text-[12.5px] leading-relaxed text-faint">
        Passcodes are server secrets — <code>ADMIN_PASSCODE</code> and <code>CASHIER_PASSCODE</code> in <code>.env</code> locally, Sites → Secrets once deployed — and never part of this page. Signing in swaps a passcode for an HttpOnly session cookie, so scripts here cannot read it or forge one. To change a passcode, change the secret and sign in again; open sessions last up to eight hours.
      </p>
    </section>
  )
}
