import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Check, Minus, Plus, Store } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'

import { categories, departments, isCannedFood, lineTotal, MAX_PIECES, pieceNoun, piecePrice, piecesPerPack, sellerBySlug } from '../../data/products'
import { useCatalogue } from '../lib/catalogue'
import { FREE_SHIPPING_AT } from '../../data/shipping'
import { ProductCard } from '../components/ProductCard'
import { Button, Container, Stepper } from '../components/ui'
import { money, useCart } from '../lib/cart'
import { cx } from '../lib/cx'

export function Product() {
  const { products, stock } = useCatalogue()
  const { slug } = useParams()
  const product = slug ? products.find((p) => p.slug === slug) : undefined
  const cart = useCart()
  const [option, setOption] = useState<string | undefined>(product?.options?.values[0])
  const [quantity, setQuantity] = useState(1)
  const [added, setAdded] = useState(false)
  const [open, setOpen] = useState<number | null>(0)

  useEffect(() => {
    setOption(product?.options?.values[0])
    setQuantity(1)
  }, [product])

  if (!product) return <Navigate to="/shop" replace />

  const seller = sellerBySlug(product.seller)
  const stockCount = stock[product.slug] ?? 0
  const outOfStock = stockCount <= 0
  const categoryLabel = categories.find((c) => c.key === product.category)?.label ?? product.category
  const departmentLabel = departments.find((d) => d.key === product.department)?.label ?? product.department
  // Canned food is sold by the piece, as a half pack or as a full pack.
  const canned = isCannedFood(product)
  const noun = pieceNoun(product)
  const packCount = piecesPerPack(product)
  const packChoices = [
    { key: 'piece', title: `1 ${noun}`, pieces: 1 },
    { key: 'half', title: 'Half pack (6)', pieces: 6 },
    { key: 'full', title: 'Full pack (12)', pieces: 12 },
  ]

  // One photo per product for now; add real detail shots when you have them.
  const related = products.filter((p) => p.slug !== product.slug && (p.category === product.category || p.seller === product.seller)).slice(0, 4)
  const sections = [
    { title: 'Details', body: product.details },
    { title: 'Materials and care', body: [product.materials] },
    {
      title: 'Shipping and returns',
      body: [
        'Packed and checked within 1 to 2 days of your order.',
        `Standard delivery takes 3 to 5 business days and is free on orders of ${money(FREE_SHIPPING_AT)} or more. Express takes 1 to 2 days.`,
        'Returns accepted within 30 days, unopened food and litter aside.',
      ],
    },
  ]

  function add() {
    if (outOfStock) return
    cart.add(product!, option, quantity)
    setAdded(true)
    window.setTimeout(() => setAdded(false), 1600)
  }

  return (
    <Container className="pt-6 sm:pt-10">
      <Link to="/shop" className="inline-flex h-9 items-center gap-1.5 text-[14px] text-muted transition-colors hover:text-fg">
        <ArrowLeft className="size-4" />
        Shop
      </Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <motion.div
          initial={{ opacity: 0, scale: 1.015 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="image-frame relative aspect-[3/4] rounded-image"
        >
          <img src={product.image} alt={product.name} className="size-full object-cover" />
          {product.badge && <span className="absolute left-4 top-4 rounded-[10px] bg-surface/90 px-2.5 py-1 text-[12px] font-medium backdrop-blur">{product.badge}</span>}
          {outOfStock && <span className="absolute right-4 top-4 rounded-[10px] bg-accent px-2.5 py-1 text-[12px] font-medium text-bg">Out of stock</span>}
        </motion.div>

        <div className="lg:pt-4">
          <p className="text-[14px] text-muted">
            {categoryLabel} · {departmentLabel}
          </p>
          <h1 className="font-display mt-2 text-[32px] leading-[1.02] sm:text-[44px] lg:text-[56px]">{product.name}</h1>
          {canned ? (
            <>
              <p className="mt-4 text-[22px] tabular-nums">
                {money(piecePrice(product))} <span className="text-[14px] text-muted">per {noun}</span>
              </p>
              <p className="mt-1 text-[13px] text-muted tabular-nums">
                {packCount > 1 ? `${packCount} ${noun}s in a pack (${money(product.price)}). ` : ''}
                Pick a piece, a half pack or a full pack of {MAX_PIECES}.
              </p>
            </>
          ) : (
            <p className="mt-4 text-[22px] tabular-nums">{money(product.price)}</p>
          )}
          <p className={cx('mt-2 text-[14px] tabular-nums', outOfStock ? 'font-medium text-accent' : 'text-muted')}>{outOfStock ? 'Out of stock' : `${stockCount} in stock`}</p>
          {seller && (
            <Link
              to={`/shop?seller=${seller.slug}`}
              className="mt-3 inline-flex items-center gap-2 rounded-[11px] border border-line px-3 py-1.5 text-[13.5px] text-muted transition-colors hover:border-fg hover:text-fg"
            >
              <Store className="size-4" />
              {seller.kind === 'brand' ? `${seller.name} · brand store` : `Sold by ${seller.name} · ${seller.city}`}
            </Link>
          )}
          <p className="mt-6 text-pretty text-[16px] leading-relaxed text-muted">{product.description}</p>

          {product.options && (
            <div className="mt-8">
              <p className="text-[14px] font-medium">
                {product.options.name} <span className="ml-1 font-normal text-muted">{option}</span>
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {product.options.values.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setOption(v)}
                    aria-pressed={option === v}
                    className={cx(
                      'h-10 rounded-[12px] border px-4 text-[14px] transition-[background-color,color,border-color,transform] duration-200 active:scale-[0.96]',
                      option === v ? 'border-fg bg-fg text-bg' : 'border-line-strong text-fg hover:border-fg',
                    )}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          )}

          {canned ? (
            <div className="mt-8">
              <p className="text-[14px] font-medium">
                Choose an amount <span className="ml-1 font-normal text-muted">piece, half pack or full pack</span>
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {packChoices.map((choice) => {
                  const active = quantity === choice.pieces
                  return (
                    <button
                      key={choice.key}
                      type="button"
                      onClick={() => setQuantity(choice.pieces)}
                      aria-pressed={active}
                      className={cx(
                        'rounded-[12px] border px-4 py-3 text-left transition-[background-color,color,border-color,transform] duration-200 active:scale-[0.98]',
                        active ? 'border-fg bg-fg text-bg' : 'border-line-strong text-fg hover:border-fg',
                      )}
                    >
                      <span className="block text-[14px] font-medium">{choice.title}</span>
                      <span className={cx('mt-0.5 block text-[12.5px] tabular-nums', active ? 'opacity-80' : 'text-muted')}>
                        {choice.pieces === 1 ? `1 ${noun}` : `${choice.pieces} ${noun}s`} · {money(lineTotal(product, choice.pieces))}
                      </span>
                    </button>
                  )
                })}
              </div>
              <Button size="md" onClick={add} disabled={outOfStock} className={cx('mt-3 h-12 w-full disabled:cursor-not-allowed disabled:opacity-50', added && 'bg-accent hover:bg-accent')}>
                {outOfStock ? (
                  'Out of stock'
                ) : added ? (
                  <>
                    <Check />
                    Added to bag
                  </>
                ) : (
                  `Add ${quantity} ${noun}${quantity === 1 ? '' : 's'} to bag for ${money(lineTotal(product, quantity))}`
                )}
              </Button>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-[144px_1fr]">
              <Stepper value={quantity} onChange={setQuantity} />
              <Button size="md" onClick={add} disabled={outOfStock} className={cx('h-12 w-full disabled:cursor-not-allowed disabled:opacity-50', added && 'bg-accent hover:bg-accent')}>
                {outOfStock ? (
                  'Out of stock'
                ) : added ? (
                  <>
                    <Check />
                    Added to bag
                  </>
                ) : (
                  `Add to bag for ${money(product.price * quantity)}`
                )}
              </Button>
            </div>
          )}
          <p className="mt-3 text-[13px] text-faint">Free standard shipping on orders of {money(FREE_SHIPPING_AT)} or more. 30 day returns.</p>

          <ul className="mt-10 divide-y divide-line border-y border-line">
            {sections.map((s, i) => {
              const isOpen = open === i
              return (
                <li key={s.title}>
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i)} className="flex h-14 w-full items-center justify-between text-left text-[15px] font-medium">
                    {s.title}
                    {isOpen ? <Minus className="size-4 text-muted" /> : <Plus className="size-4 text-muted" />}
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
                        <ul className="flex flex-col gap-1.5 pb-5 text-[14.5px] leading-relaxed text-muted">
                          {s.body.map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              )
            })}
          </ul>
        </div>
      </div>

      <section className="pt-24 sm:pt-32">
        <h2 className="font-display text-[26px] sm:text-[36px] lg:text-[44px]">You may also like</h2>
        <div className="mt-10 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 sm:gap-y-10 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
          {related.map((p, i) => (
            <ProductCard key={p.slug} product={p} index={i} />
          ))}
        </div>
      </section>
    </Container>
  )
}
