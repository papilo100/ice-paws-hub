import { AnimatePresence, motion } from 'motion/react'
import { SlidersHorizontal, Star, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { brandStores, categories, departments, foodTypeOf, foodTypes, sellerBySlug, shops } from '../../data/products'
import { useCatalogue } from '../lib/catalogue'
import { ProductCard } from '../components/ProductCard'
import { Button, Container } from '../components/ui'
import { cx } from '../lib/cx'

const priceOptions = [
  { key: '', label: 'Any price' },
  { key: '0-14999', label: 'Under ₦15,000' },
  { key: '15000-50000', label: '₦15,000 to ₦50,000' },
  { key: '50001-', label: 'Over ₦50,000' },
]
const sortOptions = [
  { key: 'featured', label: 'Featured' },
  { key: 'new', label: 'Newest' },
  { key: 'price-asc', label: 'Price, low to high' },
  { key: 'price-desc', label: 'Price, high to low' },
]

export function Shop() {
  const { products, loaded, error, refresh } = useCatalogue()
  const [params, setParams] = useSearchParams()
  const [mobileOpen, setMobileOpen] = useState(false)
  const search = params.get('search') ?? ''
  const category = params.get('category') ?? ''
  const department = params.get('department') ?? ''
  const foodType = params.get('type') ?? ''
  const sellerSlug = params.get('seller') ?? ''
  const brandSlug = params.get('brand') ?? ''
  const price = params.get('price') ?? ''
  const sort = params.get('sort') ?? 'featured'
  const shop = sellerBySlug(sellerSlug)
  const brand = sellerBySlug(brandSlug)

  function update(next: Record<string, string>) {
    const merged = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) v ? merged.set(k, v) : merged.delete(k)
    setParams(merged, { replace: true })
  }

  const list = useMemo(() => {
    let items = products.filter(
      (p) =>
        (!category || p.category === category) &&
        (!department || p.department === department) &&
        (!foodType || foodTypeOf(p) === foodType) &&
        (!sellerSlug || p.seller === sellerSlug) &&
        (!brandSlug || p.seller === brandSlug),
    )
    if (price) {
      const [min, max] = price.split('-').map((v) => (v === '' ? undefined : Number(v)))
      // Both ends are included, and the bands do not overlap, so a product at
      // ₦15,000 or ₦50,000 shows in exactly one band.
      items = items.filter((p) => (min === undefined || p.price >= min) && (max === undefined || p.price <= max))
    }
    if (search) {
      // Every word must match somewhere in the product, its brand or its shop.
      const words = search.toLowerCase().split(/\s+/).filter(Boolean)
      items = items.filter((p) => {
        const seller = sellerBySlug(p.seller)
        const haystack = `${p.name} ${p.short ?? ''} ${p.description ?? ''} ${seller?.name ?? ''}`.toLowerCase()
        return words.every((word) => haystack.includes(word))
      })
    }
    if (sort === 'price-asc') items = [...items].sort((a, b) => a.price - b.price)
    if (sort === 'price-desc') items = [...items].sort((a, b) => b.price - a.price)
    if (sort === 'new') items = [...items].sort((a, b) => (b.badge === 'New' ? 1 : 0) - (a.badge === 'New' ? 1 : 0))
    if (sort === 'featured') items = [...items].sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0))
    return items
  }, [category, department, foodType, sellerSlug, brandSlug, price, search, sort, products])

  const title =
    shop?.name ??
    brand?.name ??
    departments.find((d) => d.key === department)?.label ??
    foodTypes.find((t) => t.key === foodType)?.label ??
    categories.find((c) => c.key === category)?.label ??
    'Everything'
  const activeCount =
    (category ? 1 : 0) + (department ? 1 : 0) + (foodType ? 1 : 0) + (sellerSlug ? 1 : 0) + (brandSlug ? 1 : 0) + (price ? 1 : 0) + (search ? 1 : 0)
  const activeSeller = shop ?? brand

  const filters = (
    <div className="flex flex-col gap-8">
      <FilterGroup label="Search">
        <input
          type="search"
          className="h-10 w-full min-w-0 rounded-control border border-line-strong bg-surface px-4 text-[15px] text-fg placeholder:text-faint focus:border-fg focus:outline-none"
          placeholder="Search products…"
          value={search}
          onChange={(e) => update({ search: e.target.value })}
        />
      </FilterGroup>
      <FilterGroup label="Food">
        {[{ key: '', label: 'All food' }, ...foodTypes].map((t) => (
          <FilterOption key={t.key} active={foodType === t.key} onClick={() => update({ type: t.key })}>
            {t.label}
            <span className="ml-auto text-[12.5px] tabular-nums text-faint">
              {t.key ? products.filter((p) => foodTypeOf(p) === t.key).length : products.filter((p) => p.department === 'food' || p.department === 'treats').length}
            </span>
          </FilterOption>
        ))}
      </FilterGroup>
      <FilterGroup label="Department">
        {[{ key: '', label: 'All departments' }, ...departments].map((d) => (
          <FilterOption key={d.key} active={department === d.key} onClick={() => update({ department: d.key })}>
            {d.label}
            <span className="ml-auto text-[12.5px] tabular-nums text-faint">
              {d.key ? products.filter((p) => p.department === d.key).length : products.length}
            </span>
          </FilterOption>
        ))}
      </FilterGroup>
      <FilterGroup label="For">
        {[{ key: '', label: 'Every animal' }, ...categories].map((c) => (
          <FilterOption key={c.key} active={category === c.key} onClick={() => update({ category: c.key })}>
            {c.label}
            <span className="ml-auto text-[12.5px] tabular-nums text-faint">{c.key ? products.filter((p) => p.category === c.key).length : products.length}</span>
          </FilterOption>
        ))}
      </FilterGroup>
      <FilterGroup label="Independent shops">
        {[{ slug: '', name: 'All shops' }, ...shops].map((s) => (
          <FilterOption key={s.slug} active={sellerSlug === s.slug} onClick={() => update({ seller: s.slug, brand: '' })}>
            {s.name}
            <span className="ml-auto text-[12.5px] tabular-nums text-faint">{s.slug ? products.filter((p) => p.seller === s.slug).length : products.length}</span>
          </FilterOption>
        ))}
      </FilterGroup>
      <FilterGroup label="Price">
        {priceOptions.map((p) => (
          <FilterOption key={p.key} active={price === p.key} onClick={() => update({ price: p.key })}>
            {p.label}
          </FilterOption>
        ))}
      </FilterGroup>
    </div>
  )

  return (
    <Container className="pt-10 sm:pt-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[14px] text-muted">{activeSeller ? (activeSeller.kind === 'brand' ? 'Brand store' : 'Independent shop') : 'Shop'}</p>
          <h1 className="font-display mt-2 text-[34px] sm:text-[48px] lg:text-[56px]">
            {title} <span className="text-[24px] text-faint">{list.length}</span>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" className="lg:hidden" onClick={() => setMobileOpen(true)}>
            <SlidersHorizontal />
            Filters{activeCount > 0 && ` (${activeCount})`}
          </Button>
          <label className="relative">
            <span className="sr-only">Brand</span>
            <select
              value={brandSlug}
              onChange={(e) => update({ brand: e.target.value, seller: '' })}
              className="h-10 max-w-full appearance-none rounded-[12px] border border-line-strong bg-transparent pl-4 pr-9 text-[14px] focus:border-fg focus:outline-none sm:max-w-[190px]"
            >
              <option value="">All brands</option>
              {brandStores.map((b) => (
                <option key={b.slug} value={b.slug}>
                  {b.name}
                </option>
              ))}
            </select>
            <Chevron />
          </label>
          <label className="relative">
            <span className="sr-only">Sort</span>
            <select value={sort} onChange={(e) => update({ sort: e.target.value })} className="h-10 appearance-none rounded-[12px] border border-line-strong bg-transparent pl-4 pr-9 text-[14px] focus:border-fg focus:outline-none">
              {sortOptions.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <Chevron />
          </label>
        </div>
      </div>

      {/* The filter sidebar, and its search box, start at lg. Phones and
          tablets get the same search here instead. */}
      <div className="mt-6 lg:hidden">
        <input
          type="search"
          className="h-10 w-full min-w-0 rounded-control border border-line-strong bg-surface px-4 text-[15px] text-fg placeholder:text-faint focus:border-fg focus:outline-none"
          placeholder="Search products…"
          value={search}
          onChange={(e) => update({ search: e.target.value })}
          aria-label="Search products"
        />
      </div>

      {activeSeller && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-surface px-5 py-4">
          <div className="min-w-0">
            <p className="text-[15px] font-medium">{activeSeller.name}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Star className="size-3.5 fill-current" />
                {activeSeller.rating} · since {activeSeller.since}
              </span>
              <span>{activeSeller.city}</span>
              <span>{activeSeller.blurb}</span>
            </p>
          </div>
          <Link to="/marketplace" className="text-[13.5px] text-muted underline underline-offset-4 hover:text-fg">
            All shops and brands
          </Link>
        </div>
      )}

      <div className="mt-8 grid gap-10 sm:mt-10 lg:grid-cols-[220px_1fr] lg:gap-14">
        <aside className="hidden lg:block">
          <div className="scrollbar-none sticky top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto pb-4">{filters}</div>
        </aside>
        <div>
          <motion.div layout className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 sm:gap-y-10 md:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 xl:gap-x-6">
            <AnimatePresence mode="popLayout">
              {list.map((p, i) => (
                <motion.div key={p.slug} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
                  <ProductCard product={p} index={i} />
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
          {!loaded && <p className="py-24 text-center text-[14px] text-muted">Loading the shelf…</p>}
          {loaded && list.length === 0 && (
            <div className="py-24 text-center">
              <p className="font-display text-[32px]">Nothing in this range yet</p>
              {error && <p className="mt-3 text-[13.5px] text-accent">{error}</p>}
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Button variant="secondary" onClick={() => update({ category: '', department: '', type: '', price: '', seller: '', brand: '', search: '' })}>
                  Clear filters
                </Button>
                <Button variant="secondary" onClick={() => void refresh()}>
                  Try again
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div className="fixed inset-0 z-50 bg-fg/30 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileOpen(false)}>
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-x-2 bottom-2 max-h-[85dvh] overflow-y-auto rounded-dialog bg-bg p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-drawer sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <p className="font-display text-[28px]">Filters</p>
                <button type="button" aria-label="Close" onClick={() => setMobileOpen(false)} className="grid size-10 place-items-center rounded-control hover:bg-surface-2">
                  <X className="size-5" />
                </button>
              </div>
              <div className="mt-6">{filters}</div>
              <Button className="mt-8 w-full" onClick={() => setMobileOpen(false)}>
                Show {list.length} {list.length === 1 ? 'product' : 'products'}
              </Button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Container>
  )
}

function Chevron() {
  return (
    <svg className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[13px] font-medium">{label}</p>
      <ul className="mt-3 flex flex-col gap-0.5">{children}</ul>
    </div>
  )
}

function FilterOption({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={cx('flex h-9 w-full items-center gap-2 rounded-[11px] px-2.5 text-left text-[14px] transition-colors', active ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg')}
      >
        {children}
      </button>
    </li>
  )
}
