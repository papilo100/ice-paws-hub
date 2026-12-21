import { ArrowRight } from 'lucide-react'
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'

import { departments, type Department, type Product } from '../../data/products'
import { useCatalogue } from '../lib/catalogue'
import { ProductCard } from './ProductCard'

const ease = [0.22, 1, 0.36, 1] as const

// Four cards on show; the shelf steps one product at a time.
const VISIBLE = 4
const TURN_MS = 4200

export interface ShelfFrame {
  key: Department
  title: string
  slugs: string[]
}

/**
 * A shelf that keeps moving: every few seconds the row traveles one place to the
 * left (the leading product leaves to the left) and a new product drops down into
 * the frame at the far end. Pauses on hover or focus, and never moves at all when
 * the reader has asked for reduced motion.
 */
export function Shelf({ frame }: { frame: ShelfFrame }) {
  const { products } = useCatalogue()
  const reduceMotion = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { margin: '0px 0px -10% 0px' })
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  // The curated four lead; the rest of the department follows so the shelf has
  // somewhere to travel to.
  const pool = useMemo<Product[]>(() => {
    const curated = frame.slugs.map((slug) => products.find((p) => p.slug === slug)).filter((p): p is Product => Boolean(p))
    const rest = products.filter((p) => p.department === frame.key && !frame.slugs.includes(p.slug))
    return [...curated, ...rest]
  }, [frame, products])

  const turns = pool.length > VISIBLE

  useEffect(() => {
    if (!inView || paused || reduceMotion || !turns) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return
      setIndex((i) => (i + 1) % pool.length)
    }, TURN_MS)
    return () => window.clearInterval(id)
  }, [inView, paused, reduceMotion, turns, pool.length])

  const visible = Array.from({ length: Math.min(VISIBLE, pool.length) }, (_, i) => pool[(index + i) % pool.length])
  const blurb = departments.find((d) => d.key === frame.key)?.blurb

  return (
    <div
      ref={ref}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted">{blurb}</p>
          <h3 className="font-display mt-1.5 text-[28px] leading-none">{frame.title}</h3>
        </div>
        <Link
          to={`/shop?department=${frame.key}`}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[11px] border border-line-strong px-3 text-[13.5px] transition-colors hover:border-fg"
        >
          Shop all
          <ArrowRight className="size-3.5" />
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4 lg:gap-x-6">
        <AnimatePresence initial={false} mode="popLayout">
          {visible.map((product, i) => (
            <motion.div
              key={product.slug}
              layout="position"
              initial={reduceMotion ? false : { opacity: 0, y: -44 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -140 }}
              transition={{ duration: 0.55, ease }}
            >
              <ProductCard product={product} index={i} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}
