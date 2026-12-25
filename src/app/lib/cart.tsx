import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { lineTotal, maxQuantity, type Product } from '../../data/products'
import { useCatalogue } from './catalogue'

interface CartLine {
  slug: string
  option?: string
  quantity: number
}

interface CartState {
  open: boolean
  add: (product: Product, option?: string, quantity?: number) => void
  setQuantity: (slug: string, option: string | undefined, quantity: number) => void
  remove: (slug: string, option?: string) => void
  clear: () => void
  restore: (lines: { slug: string; option?: string; quantity: number }[]) => void
  setOpen: (open: boolean) => void
  count: number
  subtotal: number
  items: (CartLine & { product: Product })[]
}

const CartContext = createContext<CartState | null>(null)
const KEY = 'ice-paws-hub-cart'
// The Worker rejects quantities above this, so the bag never reaches checkout
// with a line it would refuse.
const MAX_QUANTITY = 99

export function CartProvider({ children }: { children: ReactNode }) {
  const { products, stock, loaded } = useCatalogue()
  const productBySlug = useMemo(() => new Map(products.map((product) => [product.slug, product])), [products])
  // Only products with stock in the dashboard can be bagged and checked out.
  const inStockSlugs = useMemo(() => new Set(products.filter((p) => (stock[p.slug] ?? 0) > 0).map((p) => p.slug)), [products, stock])
  const [lines, setLines] = useState<CartLine[]>(() => {
    try {
      const raw = localStorage.getItem(KEY)
      return raw ? (JSON.parse(raw) as CartLine[]) : []
    } catch {
      return []
    }
  })
  const [open, setOpen] = useState(false)

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(lines))
  }, [lines])

  // Drop a line when its product is removed from the shelf or runs out of stock.
  // Canned food lines are capped at 12 pieces. Wait for the server catalogue
  // first, or the saved bag would be emptied on load.
  useEffect(() => {
    if (!loaded) return
    setLines((prev) => {
      let changed = false
      const next: CartLine[] = []
      for (const line of prev) {
        const product = productBySlug.get(line.slug)
        if (!product || !inStockSlugs.has(line.slug)) {
          changed = true
          continue
        }
        const cap = Math.min(maxQuantity(product), stock[line.slug] ?? maxQuantity(product))
        if (line.quantity > cap) {
          changed = true
          next.push({ ...line, quantity: cap })
        } else next.push(line)
      }
      return changed ? next : prev
    })
  }, [productBySlug, inStockSlugs, stock, loaded])

  const same = (a: CartLine, slug: string, option?: string) => a.slug === slug && (a.option ?? '') === (option ?? '')

  const add = useCallback((product: Product, option?: string, quantity = 1) => {
    if (!inStockSlugs.has(product.slug)) return
    const cap = Math.min(MAX_QUANTITY, maxQuantity(product), stock[product.slug] ?? MAX_QUANTITY)
    setLines((prev) => {
      const existing = prev.find((l) => same(l, product.slug, option))
      if (existing) return prev.map((l) => (l === existing ? { ...l, quantity: Math.min(cap, l.quantity + quantity) } : l))
      return [...prev, { slug: product.slug, option, quantity: Math.min(cap, quantity) }]
    })
    setOpen(true)
  }, [inStockSlugs])

  const setQuantity = useCallback(
    (slug: string, option: string | undefined, quantity: number) => {
      const product = productBySlug.get(slug)
      const cap = Math.min(MAX_QUANTITY, product ? Math.min(maxQuantity(product), stock[slug] ?? MAX_QUANTITY) : MAX_QUANTITY)
      setLines((prev) =>
        quantity <= 0
          ? prev.filter((l) => !same(l, slug, option))
          : prev.map((l) => (same(l, slug, option) ? { ...l, quantity: Math.min(cap, quantity) } : l)),
      )
    },
    [productBySlug],
  )

  const remove = useCallback((slug: string, option?: string) => setLines((prev) => prev.filter((l) => !same(l, slug, option))), [])
  const clear = useCallback(() => setLines([]), [])
  const restore = useCallback((incoming: { slug: string; option?: string; quantity: number }[]) => {
    setLines(incoming.map((line) => ({ slug: line.slug, option: line.option, quantity: line.quantity })))
  }, [])

  const value = useMemo<CartState>(() => {
    const items = lines.flatMap((l) => {
      const product = productBySlug.get(l.slug)
      return product ? [{ ...l, product }] : []
    })
    return {
      open,
      add,
      setQuantity,
      remove,
      clear,
      restore,
      setOpen,
      items,
      count: items.reduce((n, l) => n + l.quantity, 0),
      subtotal: items.reduce((n, l) => n + lineTotal(l.product, l.quantity), 0),
    }
  }, [lines, open, add, setQuantity, remove, clear, restore, productBySlug])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartState {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart outside CartProvider')
  return ctx
}

// Prices are held in Naira, so they format with the local separator: ₦59,950.
export const money = (value: number) => `₦${value.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`
