import { motion } from 'motion/react'
import { useState } from 'react'
import { Link } from 'react-router'

import { useCatalogue } from '../lib/catalogue'
import { money, useCart } from '../lib/cart'
import { cx } from '../lib/cx'
import { isCannedFood, pieceNoun, piecePrice, sellerBySlug, type Product } from '../../data/products'

export function ProductCard({ product, index = 0, priority }: { product: Product; index?: number; priority?: boolean }) {
  const cart = useCart()
  const { stock } = useCatalogue()
  const [added, setAdded] = useState(false)
  const seller = sellerBySlug(product.seller)
  const count = stock[product.slug] ?? 0
  const outOfStock = count <= 0
  const priceLabel = isCannedFood(product) ? `${money(piecePrice(product))} / ${pieceNoun(product)}` : money(product.price)

  function quickAdd(e: React.MouseEvent) {
    e.preventDefault()
    if (outOfStock) return
    cart.add(product, product.options?.values[0])
    setAdded(true)
    window.setTimeout(() => setAdded(false), 1400)
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -6% 0px' }}
      transition={{ duration: 0.7, delay: (index % 4) * 0.07, ease: [0.22, 1, 0.36, 1] }}
      className="group"
    >
      <Link to={`/product/${product.slug}`} className="block">
        <div className="image-frame relative aspect-[3/4] rounded-image">
          <img
            src={product.image}
            alt={product.name}
            loading={priority ? 'eager' : 'lazy'}
            className="size-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]"
          />
          {product.badge && (
            <span className="absolute left-3 top-3 rounded-[10px] bg-surface/90 px-2.5 py-1 text-[12px] font-medium text-fg backdrop-blur">{product.badge}</span>
          )}
          {outOfStock && (
            <span className="absolute right-3 top-3 rounded-[10px] bg-accent px-2.5 py-1 text-[12px] font-medium text-bg">Out of stock</span>
          )}
          {outOfStock ? (
            <span className="absolute inset-x-3 bottom-3 grid h-11 place-items-center rounded-[12px] bg-surface/90 text-[14px] font-medium text-muted backdrop-blur">Out of stock</span>
          ) : (
            <button
              type="button"
              onClick={quickAdd}
              className={cx(
                'absolute inset-x-3 bottom-3 h-11 rounded-[12px] bg-fg text-[14px] font-medium text-bg transition-[opacity,transform,background-color] duration-300 hover:bg-[#33302b] focus-visible:opacity-100 lg:translate-y-2 lg:opacity-0 lg:group-hover:translate-y-0 lg:group-hover:opacity-100 lg:focus-visible:translate-y-0',
                added && 'bg-accent hover:bg-accent',
              )}
            >
              {added ? 'Added to bag' : 'Add to bag'}
            </button>
          )}
        </div>
        <div className="mt-3.5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="line-clamp-2 text-[15px] font-medium leading-snug lg:line-clamp-1">{product.name}</h3>
            <p className="mt-1 text-[15px] tabular-nums sm:hidden">{priceLabel}</p>
            <p className="mt-0.5 truncate text-[13px] text-muted">{product.short}</p>
            {seller && <p className="mt-1 truncate text-[12px] text-faint">{seller.name}</p>}
            <p className={cx('mt-1 text-[12px] tabular-nums', outOfStock ? 'font-medium text-accent' : 'text-faint')}>
              {outOfStock ? 'Out of stock' : `${count} in stock`}
            </p>
          </div>
          <p className="hidden shrink-0 text-[15px] tabular-nums sm:block">{priceLabel}</p>
        </div>
      </Link>
    </motion.article>
  )
}
