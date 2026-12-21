import { useSyncExternalStore } from 'react'

// Walk-in till sales stay in this browser's localStorage. Online orders are saved
// on the server in D1 and read through /api/orders. The till and the admin desk
// read both.

export type SalePayment = 'cash' | 'card' | 'transfer'
// How the order reached the till: a customer at the counter, or an online order
// taken by the cashier. Older sales with no value count as walk-in.

export interface SaleLine {
  slug: string
  name: string
  price: number
  quantity: number
}

export interface Sale {
  reference: string
  at: string
  lines: SaleLine[]
  total: number
  payment: SalePayment
  tendered?: number
  change?: number
  cashier: string
  cashierEmail: string
  orderMethod?: 'walk-in' | 'online'
  refunded?: boolean
  refundedAt?: string
}

export interface StoredOrder {
  reference: string
  email: string
  items: { slug: string; option?: string; quantity: number; product: { name: string; price: number } }[]
  subtotal: number
  shipping: number
  total: number
  fulfilment: 'delivery' | 'pickup'
  payment: 'card' | 'transfer'
  method?: string
  pickup?: { name: string; address: string }
  destination?: { name: string; city?: string }
  placedAt?: string
}

const SALES_KEY = 'ice-paws-hub:sales'
const ORDER_PREFIX = 'ice-paws-hub:order:'
const EVENT = 'ice-paws-hub:records'
const VERSION_KEY = 'ice-paws-hub:records-version'
const RECORDS_VERSION = '2'

// Older builds saved demo orders and till sales in this browser. Clear them once
// so the admin desk and the till start from zero; new orders still record.
try {
  if (localStorage.getItem(VERSION_KEY) !== RECORDS_VERSION) {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i)
      if (key === SALES_KEY || key?.startsWith(ORDER_PREFIX)) localStorage.removeItem(key)
    }
    localStorage.setItem(VERSION_KEY, RECORDS_VERSION)
  }
} catch {
  // Storage can be blocked in private windows; the desk still shows zero.
}

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

const notify = () => window.dispatchEvent(new Event(EVENT))

export const readSales = (): Sale[] => read<Sale[]>(SALES_KEY, []).sort((a, b) => b.at.localeCompare(a.at))

export function recordSale(sale: Sale) {
  const next = [sale, ...read<Sale[]>(SALES_KEY, [])].slice(0, 200)
  localStorage.setItem(SALES_KEY, JSON.stringify(next))
  notify()
}

export function readOrders(): StoredOrder[] {
  const orders: StoredOrder[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(ORDER_PREFIX)) continue
    const order = read<StoredOrder | null>(key, null)
    if (order?.reference) orders.push(order)
  }
  return orders.sort((a, b) => (b.placedAt ?? '').localeCompare(a.placedAt ?? ''))
}

const subscribe = (onChange: () => void) => {
  window.addEventListener(EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

// Snapshot strings keep useSyncExternalStore stable between renders.
export const useSales = (): Sale[] => {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(SALES_KEY) ?? '[]', () => '[]')
  try {
    return (JSON.parse(raw) as Sale[]).sort((a, b) => b.at.localeCompare(a.at))
  } catch {
    return []
  }
}

export const useOrders = (): StoredOrder[] => {
  const stamp = useSyncExternalStore(
    subscribe,
    () => `${localStorage.length}:${readOrders().map((o) => o.reference).join(',')}`,
    () => '',
  )
  void stamp
  return readOrders()
}

export const saleReference = () => {
  const stamp = Date.now().toString(36).toUpperCase().slice(-6)
  return `TILL-${stamp}`
}

export function refundSale(reference: string) {
  const sales = read<Sale[]>(SALES_KEY, [])
  const next = sales.map((sale) => (sale.reference === reference ? { ...sale, refunded: true, refundedAt: new Date().toISOString() } : sale))
  localStorage.setItem(SALES_KEY, JSON.stringify(next))
  notify()
}

export const takings = (sales: Sale[]) => sales.filter((sale) => !sale.refunded).reduce((sum, sale) => sum + sale.total, 0)

export const formatStamp = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'
