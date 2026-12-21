import { PackagePlus, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'

import { brandStores, categories, departments, sellerBySlug, shops, type Category, type Department } from '../../data/products'
import { money } from '../lib/cart'
import { addProduct, addStock, removeProduct, useCatalogue } from '../lib/catalogue'
import { useSession } from '../lib/session'
import { Button, inputClass } from './ui'

function StockRow({ slug, name, meta, stock, canRemove }: { slug: string; name: string; meta: string; stock: number; canRemove: boolean }) {
  const [units, setUnits] = useState('10')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function add(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const result = await addStock(slug, Number(units))
    setBusy(false)
    if (result.error) {
      setError(result.error)
      setNote('')
      return
    }
    setError('')
    setNote(`Added ${Math.floor(Number(units))}.`)
  }

  async function remove() {
    if (busy) return
    setBusy(true)
    const result = await removeProduct(slug)
    setBusy(false)
    if (result.error) setError(result.error)
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
      <span className="min-w-0 flex-1 basis-44">
        <span className="block truncate text-[13.5px] font-medium">{name}</span>
        <span className="mt-0.5 block truncate text-[12px] text-muted">{meta}</span>
      </span>
      <span className="w-16 shrink-0 text-right text-[13px] tabular-nums">
        {stock} <span className="text-[11.5px] text-faint">in stock</span>
      </span>
      <form onSubmit={add} className="flex shrink-0 items-center gap-1.5">
        <label className="sr-only" htmlFor={`stock-${slug}`}>
          Units to add for {name}
        </label>
        <input
          id={`stock-${slug}`}
          type="number"
          min={1}
          step={1}
          value={units}
          onChange={(e) => setUnits(e.target.value)}
          className="h-9 w-20 rounded-[11px] border border-line-strong bg-surface px-2.5 text-[13px] tabular-nums text-fg focus:border-fg focus:outline-none"
        />
        <Button type="submit" size="sm" variant="secondary" className="h-9 px-3 text-[13px]" disabled={busy}>
          Add stock
        </Button>
      </form>
      {canRemove ? (
        <button
          type="button"
          onClick={remove}
          disabled={busy}
          aria-label={`Remove ${name} from the shelf`}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[11px] border border-line-strong px-3 text-[13px] text-muted transition-colors hover:border-accent hover:text-accent"
        >
          <Trash2 className="size-3.5" />
          Remove
        </button>
      ) : null}
      {(note || error) && <span className="w-full text-[12px] text-muted">{error || note}</span>}
    </li>
  )
}

/**
 * The product and stock desk. Admin and cashier can add a product in any
 * category or shelf and add stock. Only an admin sees the Remove button, and
 * the catalogue store also refuses a remove from any other role.
 */
export function ProductAdmin() {
  const { user } = useSession()
  const { products, stock } = useCatalogue()
  const canRemove = user?.role === 'admin'

  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [category, setCategory] = useState<Category>('dogs')
  const [department, setDepartment] = useState<Department>('food')
  const [seller, setSeller] = useState(shops[0].slug)
  const [short, setShort] = useState('')
  const [description, setDescription] = useState('')
  const [image, setImage] = useState('')
  const [stockQty, setStockQty] = useState('10')
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const result = await addProduct({
      name,
      price: Number(price),
      category,
      department,
      seller,
      short,
      description,
      image,
      stock: Number(stockQty),
    })
    setBusy(false)
    if (result.error || !result.product) {
      setNotice({ kind: 'error', text: result.error ?? 'Could not add the product.' })
      return
    }
    setNotice({ kind: 'ok', text: `${result.product.name} is now on the shop shelf.` })
    setName('')
    setPrice('')
    setShort('')
    setDescription('')
    setImage('')
    setStockQty('10')
  }

  const needle = query.trim().toLowerCase()
  const list = useMemo(() => {
    if (!needle) return products
    return products.filter((p) => {
      const sellerName = sellerBySlug(p.seller)?.name ?? ''
      const shelf = departments.find((d) => d.key === p.department)?.label ?? ''
      const kind = categories.find((c) => c.key === p.category)?.label ?? ''
      return `${p.name} ${sellerName} ${shelf} ${kind}`.toLowerCase().includes(needle)
    })
  }, [products, needle])
  const shown = list.slice(0, 40)

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={submit} className="rounded-card border border-line bg-surface p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-[16px] font-medium">
          <PackagePlus className="size-4" />
          Add a product
        </h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          {user?.role === 'admin' ? 'Admin' : 'Cashier'} access: pick a category and a shelf. The product shows on the shop shelf for every visitor.
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="sm:col-span-2 lg:col-span-1">
            <span className="mb-1.5 block text-[13px] font-medium">Product name</span>
            <input required className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Chicken jerky, 200 g" />
          </label>
          <label>
            <span className="mb-1.5 block text-[13px] font-medium">Price (₦)</span>
            <input
              required
              type="number"
              min={1}
              step="any"
              inputMode="decimal"
              className={inputClass}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="12500"
            />
          </label>
          <label>
            <span className="mb-1.5 block text-[13px] font-medium">Stock to start</span>
            <input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              className={inputClass}
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
              placeholder="10"
            />
          </label>
          <label>
            <span className="mb-1.5 block text-[13px] font-medium">Category (who it is for)</span>
            <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {categories.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1.5 block text-[13px] font-medium">Shelf (department)</span>
            <select className={inputClass} value={department} onChange={(e) => setDepartment(e.target.value as Department)}>
              {departments.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1.5 block text-[13px] font-medium">Shop or brand</span>
            <select className={inputClass} value={seller} onChange={(e) => setSeller(e.target.value)}>
              <optgroup label="Independent shops">
                {shops.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Brand stores">
                {brandStores.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1.5 block text-[13px] font-medium">Short line (optional)</span>
            <input className={inputClass} value={short} onChange={(e) => setShort(e.target.value)} placeholder="Air-dried, 200 g pouch" />
          </label>
          <label className="sm:col-span-2 lg:col-span-3">
            <span className="mb-1.5 block text-[13px] font-medium">Description (optional)</span>
            <input className={inputClass} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is in the pack and who it suits." />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1.5 block text-[13px] font-medium">Image link (optional)</span>
            <input className={inputClass} value={image} onChange={(e) => setImage(e.target.value)} placeholder="/images/dog-food-bag.jpg" />
          </label>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}>
            Add product
          </Button>
          {notice && <p className={notice.kind === 'error' ? 'text-[13px] text-accent' : 'text-[13px] text-muted'}>{notice.text}</p>}
        </div>
      </form>

      <section className="min-w-0 rounded-card border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[16px] font-medium">Stock</h2>
            <p className="mt-0.5 text-[12.5px] text-muted">Add stock to any product. The count is shared by the shop and the till, on every device.</p>
          </div>
          <label className="relative w-full sm:w-64">
            <span className="sr-only">Search products</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products…"
              aria-label="Search products for stock"
              className="h-10 w-full rounded-[12px] border border-line-strong bg-surface px-3.5 text-[13.5px] text-fg placeholder:text-faint focus:border-fg focus:outline-none"
            />
          </label>
        </div>
        <ul className="max-h-[460px] divide-y divide-line overflow-y-auto">
          {shown.map((p) => {
            const sellerName = sellerBySlug(p.seller)?.name ?? p.seller
            const shelf = departments.find((d) => d.key === p.department)?.label ?? p.department
            const kind = categories.find((c) => c.key === p.category)?.label ?? p.category
            return (
              <StockRow
                key={p.slug}
                slug={p.slug}
                name={p.name}
                meta={`${sellerName} · ${kind} · ${shelf} · ${money(p.price)}`}
                stock={stock[p.slug] ?? 0}
                canRemove={canRemove}
              />
            )
          })}
          {shown.length === 0 && <li className="px-5 py-8 text-[14px] text-muted">No product matches “{query.trim()}”.</li>}
        </ul>
        {list.length > shown.length && (
          <p className="border-t border-line px-5 py-3 text-[12.5px] text-muted">
            Showing {shown.length} of {list.length} products. Search to find a product by name, brand or shelf.
          </p>
        )}
      </section>
    </div>
  )
}
