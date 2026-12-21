import { useMemo, useSyncExternalStore } from 'react'

import { products as baseProducts, type Category, type Department, type Product } from '../../data/products'

// The shop catalogue comes from the Worker: products added by staff, products
// removed from the shelf and stock counts live on the server, so every visitor
// and device sees the same shelf. The static products are the base list.

export interface NewProductInput {
  name: string
  price: number
  category: Category
  department: Department
  seller: string
  short?: string
  description?: string
  image?: string
  stock?: number
}

interface CatalogueState {
  custom: Product[]
  hidden: string[]
  stock: Record<string, number>
  loaded: boolean
  error: string | null
}

let state: CatalogueState = { custom: [], hidden: [], stock: {}, loaded: false, error: null }
let version = 0
const listeners = new Set<() => void>()

function emit() {
  version += 1
  for (const listener of listeners) listener()
}

const subscribe = (onChange: () => void) => {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

const snapshot = () => `${version}`

export async function refreshCatalogue(): Promise<void> {
  try {
    const response = await fetch('/api/catalogue', {
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
      cache: 'no-store',
    })
    if (!response.ok) throw new Error('catalogue')
    const data = (await response.json()) as { custom?: Product[]; hidden?: string[]; stock?: Record<string, number> }
    state = {
      custom: Array.isArray(data.custom) ? data.custom : [],
      hidden: Array.isArray(data.hidden) ? data.hidden : [],
      stock: data.stock && typeof data.stock === 'object' ? data.stock : {},
      loaded: true,
      error: null,
    }
  } catch {
    // Keep any list already on screen; the page still shows the last good shelf.
    state = { ...state, loaded: true, error: 'Could not load the shop catalogue. Check your connection and try again.' }
  }
  emit()
}

let started = false
function start() {
  if (started || typeof window === 'undefined') return
  started = true
  void refreshCatalogue()
  // Another tab, phone or member of staff may change the shelf; refresh when
  // this tab comes back into view.
  window.addEventListener('focus', () => void refreshCatalogue())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshCatalogue()
  })
}

async function postJson(path: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    })
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
    return { ok: response.ok, data }
  } catch {
    return { ok: false, data: { error: 'Could not reach the server. Try again.' } }
  }
}

export async function addProduct(input: NewProductInput): Promise<{ product?: Product; error?: string }> {
  const { ok, data } = await postJson('/api/catalogue/products', input)
  if (!ok || !data.product) return { error: typeof data.error === 'string' ? data.error : 'Could not add the product.' }
  await refreshCatalogue()
  return { product: data.product as Product }
}

export async function addStock(slug: string, units: number): Promise<{ error?: string }> {
  const { ok, data } = await postJson('/api/catalogue/stock', { slug, units })
  if (!ok) return { error: typeof data.error === 'string' ? data.error : 'Could not add the stock.' }
  await refreshCatalogue()
  return {}
}

export interface StockLine {
  slug: string
  quantity: number
}

async function changeStock(action: 'take' | 'restore', lines: StockLine[]): Promise<{ error?: string }> {
  const { ok, data } = await postJson('/api/catalogue/stock/batch', { action, lines })
  if (!ok) return { error: typeof data.error === 'string' ? data.error : 'Could not update the stock.' }
  await refreshCatalogue()
  return {}
}

export function takeStock(lines: StockLine[]): Promise<{ error?: string }> {
  return changeStock('take', lines)
}

export function restoreStock(lines: StockLine[]): Promise<{ error?: string }> {
  return changeStock('restore', lines)
}

export async function removeProduct(slug: string): Promise<{ error?: string }> {
  const { ok, data } = await postJson('/api/catalogue/remove', { slug })
  if (!ok) return { error: typeof data.error === 'string' ? data.error : 'Could not remove the product.' }
  await refreshCatalogue()
  return {}
}

export function useCatalogue() {
  start()
  const key = useSyncExternalStore(subscribe, snapshot, () => '0')
  return useMemo(() => {
    const hidden = new Set(state.hidden)
    const products = [...baseProducts.filter((p) => !hidden.has(p.slug)), ...state.custom.filter((p) => !hidden.has(p.slug))]
    return {
      products,
      custom: state.custom,
      stock: state.stock,
      loaded: state.loaded,
      error: state.error,
      refresh: refreshCatalogue,
      addProduct,
      addStock,
      takeStock,
      restoreStock,
      removeProduct,
    }
    // key changes when the store refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
}
