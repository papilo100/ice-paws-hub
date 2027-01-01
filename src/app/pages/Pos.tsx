import { ArrowLeft, Banknote, Check, CreditCard, Landmark, LayoutDashboard, LogOut, Minus, Plus, Printer, ReceiptText, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { departments, isCannedFood, lineTotal, maxQuantity, pieceNoun, piecePrice, sellerBySlug, type Department, type Product } from '../../data/products'
import type { OrderSummary } from '../../data/orders'
import { Button, inputClass } from '../components/ui'
import { ProductAdmin } from '../components/ProductAdmin'
import { SearchBar } from '../components/SearchBar'
import { useCatalogue } from '../lib/catalogue'
import { money } from '../lib/cart'
import { cx } from '../lib/cx'
import { formatStamp, recordSale, refundSale, saleReference, takings, useSales, type Sale, type SalePayment } from '../lib/records'
import { completeTillSale, refundTillSale } from '../lib/till'
import { useSession } from '../lib/session'

const payments: { key: SalePayment; label: string; icon: typeof Banknote }[] = [
  { key: 'cash', label: 'Cash', icon: Banknote },
  { key: 'card', label: 'Card', icon: CreditCard },
  { key: 'transfer', label: 'Transfer', icon: Landmark },
]

const printStyles = `@media print { body * { visibility: hidden !important; } #till-receipt, #till-receipt * { visibility: visible !important; } #till-receipt { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; max-width: none !important; box-shadow: none !important; border: 0 !important; } }`

export function Pos() {
  const { user, signOut } = useSession()
  const { products, takeStock, restoreStock } = useCatalogue()
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const localSales = useSales()
  const [serverSales, setServerSales] = useState<Sale[] | null>(null)
  useEffect(() => {
    let alive = true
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
    return () => {
      alive = false
    }
  }, [])
  const [tab, setTab] = useState<'catalogue' | 'orders' | 'products'>('catalogue')
  const [refunding, setRefunding] = useState<string | null>(null)

  async function refund(sale: Sale) {
    if (sale.refunded) return
    const ok = window.confirm(`Refund ${sale.reference} for ${money(sale.total)}? Stock will be restored.`)
    if (!ok) return
    setRefunding(sale.reference)
    const result = await refundTillSale(sale, { restoreStock, markRefunded: refundSale })
    if (result.error) setError(result.error)
    else {
      try {
        await fetch(`/api/sales/${sale.reference}/refund`, { method: 'POST' })
        setServerSales((prev) =>
          prev ? prev.map((entry) => (entry.reference === sale.reference ? { ...entry, refunded: true, refundedAt: new Date().toISOString() } : entry)) : prev,
        )
      } catch {
        // Best effort.
      }
    }
    setRefunding(null)
  }
  const [orderView, setOrderView] = useState<'walk-in' | 'online'>('walk-in')
  const [query, setQuery] = useState('')
  const [department, setDepartment] = useState<Department | 'all'>('all')
  const [lines, setLines] = useState<{ slug: string; quantity: number }[]>([])
  const [payment, setPayment] = useState<SalePayment>('cash')
  const [orderMethod, setOrderMethod] = useState<'walk-in' | 'online'>('walk-in')
  const [tendered, setTendered] = useState('')
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<Sale | null>(null)

  function search(q: string) {
    setQuery(q)
    if (q) setTab('catalogue')
  }

  const shelf = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return products.filter((product) => {
      if (department !== 'all' && product.department !== department) return false
      if (!needle) return true
      const seller = sellerBySlug(product.seller)?.name ?? ''
      return `${product.name} ${product.short} ${seller}`.toLowerCase().includes(needle)
    })
  }, [query, department, products])

  const items = lines.map((line) => ({ ...line, product: products.find((p) => p.slug === line.slug)! })).filter((line) => line.product)
  const total = Math.round(items.reduce((sum, line) => sum + lineTotal(line.product, line.quantity), 0) * 100) / 100

  // The cashier picks the order method on each sale, so orders land in the right
  // list: walk-in customers here, and online orders together with storefront ones.
  const walkInSales = sales.filter((sale) => (sale.orderMethod ?? 'walk-in') === 'walk-in')
  const onlineSales = sales.filter((sale) => sale.orderMethod === 'online')
  const todayStamp = new Date().toDateString()
  const todaySales = sales.filter((sale) => new Date(sale.at).toDateString() === todayStamp)
  const todayTotal = takings(todaySales)
  const todayByPayment = todaySales.reduce(
    (sum, sale) => (sale.refunded ? sum : { ...sum, [sale.payment]: sum[sale.payment] + sale.total }),
    { cash: 0, card: 0, transfer: 0 },
  )
  const todayRefunded = todaySales.filter((sale) => sale.refunded).length
  const onlineFeed = [
    ...onlineSales.map((sale) => ({ kind: 'sale' as const, at: sale.at, sale })),
    ...orders.map((order) => ({ kind: 'order' as const, at: order.placedAt ?? '', order })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  function add(product: Product) {
    setError('')
    setLines((prev) => {
      const cap = maxQuantity(product)
      const existing = prev.find((line) => line.slug === product.slug)
      if (existing) return prev.map((line) => (line.slug === product.slug ? { ...line, quantity: Math.min(cap, line.quantity + 1) } : line))
      return [...prev, { slug: product.slug, quantity: 1 }]
    })
  }

  const setQuantity = (slug: string, quantity: number) =>
    setLines((prev) => {
      const product = products.find((p) => p.slug === slug)
      const cap = product ? maxQuantity(product) : 99
      return quantity <= 0 ? prev.filter((line) => line.slug !== slug) : prev.map((line) => (line.slug === slug ? { ...line, quantity: Math.min(cap, quantity) } : line))
    })

  async function complete() {
    if (!items.length || !user) return
    if (payment === 'cash') {
      const paid = Number(tendered)
      if (!tendered || !Number.isFinite(paid) || paid < total) {
        setError(`Cash tendered needs to cover ${money(total)}.`)
        return
      }
    }
    const paid = Number(tendered)
    const sale: Sale = {
      reference: saleReference(),
      at: new Date().toISOString(),
      lines: items.map((line) => ({ slug: line.product.slug, name: line.product.name, price: piecePrice(line.product), quantity: line.quantity })),
      total,
      payment,
      tendered: payment === 'cash' ? paid : undefined,
      change: payment === 'cash' ? Math.round((paid - total) * 100) / 100 : undefined,
      cashier: user.name,
      cashierEmail: user.email,
      orderMethod,
    }
    // Lower the shared stock count for every line in one call before the sale is
    // recorded. If any line is out of stock, no line changes and the sale is
    // refused. Nothing is recorded and nothing is charged.
    const result = await completeTillSale(sale, { takeStock, recordSale })
    if (result.error) {
      setError(result.error)
      return
    }
    // Persist the walk-in sale on the server so every device sees it.
    try {
      const response = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sale),
      })
      if (response.ok) {
        const body = (await response.json().catch(() => null)) as { sale?: Sale } | null
        setServerSales((prev) => [body?.sale ?? sale, ...(prev ?? localSales)].slice(0, 200))
      }
    } catch {
      // Best effort: the local sale is already recorded.
    }
    setReceipt(sale)
    setLines([])
    setTendered('')
    setError('')
  }

  return (
    <div className="min-h-dvh bg-bg">
      <style>{printStyles}</style>

      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1500px] items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span className="grid size-9 place-items-center rounded-[11px] bg-fg text-bg">
              <ReceiptText className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-[17px] leading-none sm:text-[20px]">
                Ice Paw’s Hub<span className="hidden sm:inline"> · Till</span>
              </p>
              <p className="mt-0.5 truncate text-[11.5px] text-muted sm:text-[12px]">
                {user?.name} · cashier on shift
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <SearchBar className="hidden md:flex" value={query} onChange={setQuery} onSearch={search} placeholder="Search the shelf…" />
            {user?.role === 'admin' && (
              <>
                <Link to="/admin" className="hidden h-9 items-center gap-1.5 rounded-[11px] border border-line-strong px-3 text-[13px] transition-colors hover:border-fg sm:inline-flex">
                  <LayoutDashboard className="size-3.5" />
                  Admin desk
                </Link>
                <Link to="/" className="hidden h-9 items-center gap-1.5 rounded-[11px] border border-line-strong px-3 text-[13px] transition-colors hover:border-fg sm:inline-flex">
                  Storefront
                </Link>
              </>
            )}
            <button type="button" onClick={signOut} className="inline-flex h-9 items-center gap-1.5 rounded-[11px] px-3 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-fg">
              <LogOut className="size-3.5" />
              Sign out
            </button>
          </div>
        </div>
        <div className="mx-auto max-w-[1500px] px-4 pb-3 sm:px-6 md:hidden">
          <SearchBar className="w-full" value={query} onChange={setQuery} onSearch={search} placeholder="Search the shelf…" />
        </div>
      </header>

      <div className="mx-auto grid max-w-[1500px] gap-4 px-4 py-5 sm:px-6 lg:grid-cols-[1fr_420px]">
        <section>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('catalogue')}
              className={cx('h-9 rounded-[11px] px-3.5 text-[13.5px] transition-colors', tab === 'catalogue' ? 'bg-fg text-bg' : 'border border-line-strong text-muted hover:border-fg hover:text-fg')}
            >
              Catalogue
            </button>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={cx('h-9 rounded-[11px] px-3.5 text-[13.5px] transition-colors', tab === 'orders' ? 'bg-fg text-bg' : 'border border-line-strong text-muted hover:border-fg hover:text-fg')}
            >
              Orders {orders.length + sales.length > 0 && <span className="tabular-nums">· {orders.length + sales.length}</span>}
            </button>
            <button
              type="button"
              onClick={() => setTab('products')}
              className={cx('h-9 rounded-[11px] px-3.5 text-[13.5px] transition-colors', tab === 'products' ? 'bg-fg text-bg' : 'border border-line-strong text-muted hover:border-fg hover:text-fg')}
            >
              Products &amp; stock
            </button>
          </div>

          {tab === 'products' ? (
            <div className="mt-4">
              <ProductAdmin />
            </div>
          ) : tab === 'catalogue' ? (
            <>
              <label className="mt-4 flex items-center justify-between gap-3">
                <span className="text-[12.5px] text-muted">
                  {query.trim() ? `${shelf.length} products match “${query.trim()}”` : `${products.length} products on the shelf`}
                </span>
                {query.trim() && (
                  <button type="button" onClick={() => setQuery('')} className="text-[12.5px] text-muted underline-offset-4 hover:text-fg hover:underline">
                    Clear
                  </button>
                )}
              </label>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {([{ key: 'all', label: 'Everything' }, ...departments] as { key: Department | 'all'; label: string }[]).map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => setDepartment(d.key)}
                    className={cx('h-8 rounded-[10px] px-2.5 text-[12.5px] transition-colors', department === d.key ? 'bg-fg text-bg' : 'border border-line text-muted hover:border-fg hover:text-fg')}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {shelf.map((product) => (
                  <li key={product.slug}>
                    <button
                      type="button"
                      onClick={() => add(product)}
                      className="flex w-full items-center gap-3 rounded-[16px] border border-line bg-surface p-2.5 text-left transition-colors hover:border-fg"
                    >
                      <span className="image-frame size-14 shrink-0 rounded-[12px]">
                        <img src={product.image} alt="" className="size-full object-cover" loading="lazy" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium">{product.name}</span>
                        <span className="mt-0.5 block truncate text-[12px] text-muted">{sellerBySlug(product.seller)?.name}</span>
                        <span className="mt-1 block text-[13.5px] tabular-nums">
                          {money(piecePrice(product))}
                          {isCannedFood(product) && <span className="text-[11.5px] text-muted"> / {pieceNoun(product)}</span>}
                        </span>
                      </span>
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2">
                        <Plus className="size-3.5" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {shelf.length === 0 && <p className="mt-6 text-[14px] text-muted">Nothing on the shelf matches “{query}”.</p>}
            </>
          ) : (
            <div className="mt-4">
              <div className="rounded-card border border-line bg-surface p-4">
                <p className="text-[12.5px] uppercase tracking-wide text-faint">Today's till sales</p>
                <div className="mt-2 flex flex-wrap items-baseline gap-4">
                  <p className="font-display text-[28px] leading-none tabular-nums">{money(todayTotal)}</p>
                  <p className="text-[13px] text-muted">{todaySales.filter((s) => !s.refunded).length} sales{todayRefunded ? ` · ${todayRefunded} refunded` : ''}</p>
                </div>
                <div className="mt-3 flex flex-wrap gap-4 text-[12.5px] text-muted">
                  <span>Cash {money(todayByPayment.cash)}</span>
                  <span>Card {money(todayByPayment.card)}</span>
                  <span>Transfer {money(todayByPayment.transfer)}</span>
                </div>
              </div>
              <p className="mt-4 text-[13.5px] leading-relaxed text-muted">
                Both kinds of order in one place: walk-in orders rung up at the counter, and orders placed online on the storefront. Online payments are already taken, so online orders are for lookup and collection, not for charging again.
              </p>

              <div className="mt-4 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setOrderView('walk-in')}
                  aria-pressed={orderView === 'walk-in'}
                  className={cx(
                    'h-9 rounded-[11px] px-3.5 text-[13px] transition-colors',
                    orderView === 'walk-in' ? 'bg-fg text-bg' : 'border border-line-strong text-muted hover:border-fg hover:text-fg',
                  )}
                >
                  Walk-in orders <span className="ml-1 tabular-nums opacity-75">{walkInSales.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOrderView('online')}
                  aria-pressed={orderView === 'online'}
                  className={cx(
                    'h-9 rounded-[11px] px-3.5 text-[13px] transition-colors',
                    orderView === 'online' ? 'bg-fg text-bg' : 'border border-line-strong text-muted hover:border-fg hover:text-fg',
                  )}
                >
                  Online orders <span className="ml-1 tabular-nums opacity-75">{onlineFeed.length}</span>
                </button>
              </div>

              {orderView === 'walk-in' ? (
                <>
                  <ul className="mt-4 flex flex-col gap-2">
                    {walkInSales.map((sale) => (
                      <SaleOrderCard key={sale.reference} sale={sale} onRefund={refund} refunding={refunding === sale.reference} />
                    ))}
                  </ul>
                  {walkInSales.length === 0 && (
                    <p className="mt-6 text-[14px] text-muted">
                      No walk-in orders yet. Choose Walk-in customer in This sale, pick products in Catalogue and complete the sale; the order lands here.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <ul className="mt-4 flex flex-col gap-2">
                    {onlineFeed.map((entry) =>
                      entry.kind === 'sale' ? (
                        <SaleOrderCard key={`sale-${entry.sale.reference}`} sale={entry.sale} onRefund={refund} refunding={refunding === entry.sale.reference} />
                      ) : (
                        <li key={`order-${entry.order.reference}`} className="rounded-[16px] border border-line bg-surface p-4">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <p className="flex flex-wrap items-center gap-2 text-[14.5px] font-medium tabular-nums">
                              {entry.order.reference}
                              <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-muted">Online</span>
                            </p>
                            <p className="text-[14px] tabular-nums">{money(entry.order.total)}</p>
                          </div>
                          <p className="mt-1 text-[13px] text-muted">
                            {entry.order.destination?.name ?? entry.order.email} · {entry.order.fulfilment === 'pickup' ? `collect at ${entry.order.pickup?.name ?? 'hub'}` : 'delivery'} · paid by {entry.order.payment === 'transfer' ? 'bank transfer' : 'Paystack (online)'}
                          </p>
                          <p className="mt-1 text-[12.5px] text-faint">
                            {formatStamp(entry.order.placedAt)} · {entry.order.items.reduce((n, item) => n + item.quantity, 0)} items
                          </p>
                        </li>
                      ),
                    )}
                  </ul>
                  {onlineFeed.length === 0 && (
                    <p className="mt-6 text-[14px] text-muted">
                      No online orders in this browser yet. Place one on the storefront, or choose Online order in This sale and complete the sale; the order lands here.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </section>

        <aside className="lg:sticky lg:top-[84px] lg:self-start">
          <div className="rounded-card border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="text-[16px] font-medium">This sale</h2>
              <span className="text-[13px] text-muted">{items.reduce((n, line) => n + line.quantity, 0)} items</span>
            </div>

            {items.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <ShoppingBagIcon />
                <p className="mt-3 text-[14px] text-muted">Tap a product to start a sale.</p>
              </div>
            ) : (
              <ul className="max-h-[42vh] divide-y divide-line overflow-y-auto px-5">
                {items.map((line) => (
                  <li key={line.slug} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">{line.product.name}</span>
                      <span className="block text-[12.5px] text-muted tabular-nums">{money(piecePrice(line.product))} each</span>
                    </span>
                    <span className="grid h-8 grid-cols-[26px_26px_26px] items-center rounded-[9px] border border-line-strong text-[13px]">
                      <button type="button" aria-label={`Fewer ${line.product.name}`} onClick={() => setQuantity(line.slug, line.quantity - 1)} className="h-full text-muted hover:text-fg">
                        <Minus className="mx-auto size-3" />
                      </button>
                      <span className="text-center tabular-nums">{line.quantity}</span>
                      <button type="button" aria-label={`More ${line.product.name}`} onClick={() => setQuantity(line.slug, line.quantity + 1)} className="h-full text-muted hover:text-fg">
                        <Plus className="mx-auto size-3" />
                      </button>
                    </span>
                    <span className="w-16 shrink-0 text-right text-[13.5px] tabular-nums">{money(lineTotal(line.product, line.quantity))}</span>
                    <button type="button" aria-label={`Remove ${line.product.name}`} onClick={() => setQuantity(line.slug, 0)} className="shrink-0 text-faint hover:text-accent">
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="border-t border-line px-5 py-4">
              <div className="flex items-baseline justify-between">
                <span className="text-[14px] text-muted">Total</span>
                <span className="text-[26px] font-medium tabular-nums">{money(total)}</span>
              </div>

              <div className="mt-4">
                <p className="text-[12.5px] text-muted">Order method</p>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:gap-2">
                  {([
                    { key: 'walk-in', label: 'Walk-in customer' },
                    { key: 'online', label: 'Online order' },
                  ] as const).map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => setOrderMethod(option.key)}
                      aria-pressed={orderMethod === option.key}
                      className={cx(
                        'h-10 rounded-[11px] border text-[12.5px] transition-colors',
                        orderMethod === option.key ? 'border-fg bg-fg text-bg' : 'border-line-strong text-muted hover:border-fg hover:text-fg',
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-1.5 sm:gap-2">
                {payments.map(({ key, label, icon: Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setPayment(key)
                      setError('')
                    }}
                    aria-pressed={payment === key}
                    className={cx(
                      'flex h-11 items-center justify-center gap-1 rounded-[11px] border text-[12px] transition-colors sm:gap-1.5 sm:text-[13px]',
                      payment === key ? 'border-fg bg-fg text-bg' : 'border-line-strong text-muted hover:border-fg hover:text-fg',
                    )}
                  >
                    <Icon className="size-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              {payment === 'cash' && (
                <label className="mt-3 block">
                  <span className="mb-1.5 block text-[12.5px] text-muted">Cash tendered</span>
                  <input
                    inputMode="decimal"
                    value={tendered}
                    onChange={(e) => {
                      setTendered(e.target.value)
                      setError('')
                    }}
                    placeholder={money(total)}
                    className={inputClass}
                  />
                  {Number(tendered) >= total && total > 0 && (
                    <span className="mt-1.5 block text-[13px] text-muted">
                      Change due <span className="font-medium text-fg tabular-nums">{money(Math.round((Number(tendered) - total) * 100) / 100)}</span>
                    </span>
                  )}
                </label>
              )}

              {error && <p className="mt-3 text-[13px] text-accent">{error}</p>}

              <Button size="lg" className="mt-4 w-full" disabled={items.length === 0} onClick={complete}>
                <Check />
                Complete sale · {money(total)}
              </Button>
              <p className="mt-2 text-center text-[12px] text-faint">No shipping at the till: the customer takes it with them.</p>
            </div>
          </div>
        </aside>
      </div>

      {receipt && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-fg/40 p-4 backdrop-blur-[2px] print:static print:block print:bg-transparent print:p-0">
          <div id="till-receipt" className="mt-10 w-full max-w-[420px] rounded-card border border-line bg-bg p-6">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-display text-[24px] leading-none">Ice Paw’s Hub</p>
                <p className="mt-1 text-[12.5px] text-muted">Point of sale · {receipt.reference}</p>
              </div>
              <button type="button" onClick={() => setReceipt(null)} className="grid size-8 place-items-center rounded-[9px] text-muted hover:bg-surface-2 print:hidden">
                <X className="size-4" />
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-1 border-y border-line py-3 text-[12.5px]">
              <dt className="text-muted">When</dt>
              <dd className="text-right">{formatStamp(receipt.at)}</dd>
              <dt className="text-muted">Cashier</dt>
              <dd className="text-right">{receipt.cashier}</dd>
              <dt className="text-muted">Payment</dt>
              <dd className="text-right capitalize">{receipt.payment}</dd>
              <dt className="text-muted">Order method</dt>
              <dd className="text-right">{receipt.orderMethod === 'online' ? 'Online order' : 'Walk-in customer'}</dd>
            </dl>

            <ul className="mt-3 flex flex-col gap-1.5 text-[13px]">
              {receipt.lines.map((line) => (
                <li key={line.slug} className="flex justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate">{line.name}</span>
                    <span className="block text-[12px] text-muted tabular-nums">
                      {line.quantity} × {money(line.price)}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">{money(line.price * line.quantity)}</span>
                </li>
              ))}
            </ul>

            <div className="mt-3 border-t border-line pt-3">
              <div className="flex justify-between text-[17px] font-medium">
                <span>Total paid</span>
                <span className="tabular-nums">{money(receipt.total)}</span>
              </div>
              {receipt.payment === 'cash' && (
                <>
                  <div className="mt-1 flex justify-between text-[13px] text-muted">
                    <span>Tendered</span>
                    <span className="tabular-nums">{money(receipt.tendered ?? 0)}</span>
                  </div>
                  <div className="mt-0.5 flex justify-between text-[13px] text-muted">
                    <span>Change</span>
                    <span className="tabular-nums">{money(receipt.change ?? 0)}</span>
                  </div>
                </>
              )}
            </div>

            <p className="mt-4 text-center text-[12px] leading-relaxed text-faint">
              Thank you. Keep this receipt for returns within 3 days. Product must be intact. Demo sale: no money moved.
            </p>

            <div className="mt-5 flex gap-2 print:hidden">
              <Button variant="secondary" className="flex-1" onClick={() => window.print()}>
                <Printer />
                Print
              </Button>
              <Button className="flex-1" onClick={() => setReceipt(null)}>
                New sale
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SaleOrderCard({ sale, onRefund, refunding }: { sale: Sale; onRefund?: (sale: Sale) => void; refunding?: boolean }) {
  const online = sale.orderMethod === 'online'
  return (
    <li className="rounded-[16px] border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="flex flex-wrap items-center gap-2 text-[14.5px] font-medium tabular-nums">
          {sale.reference}
          <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-muted">{online ? 'Online' : 'Walk-in'}</span>
          {sale.refunded && <span className="rounded-full border border-accent px-2 py-0.5 text-[11px] font-medium text-accent">Refunded</span>}
        </p>
        <p className="text-[14px] tabular-nums">{money(sale.total)}</p>
      </div>
      <p className="mt-1 text-[13px] text-muted">
        {online ? 'Online order' : 'Walk-in customer'} · paid by {sale.payment === 'transfer' ? 'bank transfer' : sale.payment} · cashier {sale.cashier}
      </p>
      <p className="mt-1 text-[12.5px] text-faint">
        {formatStamp(sale.at)} · {sale.lines.reduce((n, line) => n + line.quantity, 0)} items
      </p>
      <ul className="mt-2 flex flex-col gap-0.5 border-t border-line pt-2 text-[12.5px] text-muted">
        {sale.lines.map((line) => (
          <li key={line.slug} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">
              {line.quantity} × {line.name}
            </span>
            <span className="shrink-0 tabular-nums">{money(line.price * line.quantity)}</span>
          </li>
        ))}
      </ul>
      {!sale.refunded && onRefund && (
        <button
          type="button"
          disabled={refunding}
          onClick={() => onRefund(sale)}
          className="mt-3 inline-flex h-8 items-center rounded-[9px] border border-line-strong px-3 text-[12.5px] transition-colors hover:border-accent hover:text-accent disabled:opacity-55"
        >
          {refunding ? 'Refunding…' : 'Refund'}
        </button>
      )}
    </li>
  )
}

function ShoppingBagIcon() {
  return (
    <span className="mx-auto grid size-11 place-items-center rounded-full bg-surface-2 text-muted">
      <ReceiptText className="size-4" />
    </span>
  )
}

export function PosBackLink() {
  return (
    <Link to="/admin" className="inline-flex items-center gap-1.5 text-[13.5px] text-muted hover:text-fg">
      <ArrowLeft className="size-3.5" />
      Back to the admin desk
    </Link>
  )
}
