import { AnimatePresence, motion } from 'motion/react'
import { Menu, Search, ShoppingBag, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'

import { brandStores, shops } from '../../data/products'
import { FREE_SHIPPING_AT } from '../../data/shipping'
import { money, useCart } from '../lib/cart'
import { cx } from '../lib/cx'
import { SearchBar } from './SearchBar'

const links = [
  { to: '/shop', label: 'Shop' },
  { to: '/shop?category=dogs', label: 'Dogs' },
  { to: '/shop?category=cats', label: 'Cats' },
  { to: '/shop?department=food', label: 'Food' },
  { to: '/services', label: 'Boarding & grooming' },
  { to: '/marketplace', label: 'Brands & shops' },
  { to: '/about', label: 'About' },
]

export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cx('inline-flex items-center gap-2', className)}>
      <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
        <ellipse cx="6.4" cy="9.2" rx="1.85" ry="2.45" />
        <ellipse cx="10.5" cy="5.9" rx="1.85" ry="2.6" />
        <ellipse cx="15.3" cy="5.9" rx="1.85" ry="2.6" />
        <ellipse cx="18.4" cy="9.6" rx="1.85" ry="2.45" />
        <path d="M12.4 11.1c2.75 0 5.5 2.25 5.5 4.8 0 2.05-1.65 3.4-3.75 3.4-1 0-1.55-.32-2.32-.32s-1.32.32-2.32.32c-2.1 0-3.75-1.35-3.75-3.4 0-2.55 2.75-4.8 5.5-4.8z" />
      </svg>
      <span className="font-display text-[21px] leading-none sm:text-[24px]">Ice Paw’s Hub</span>
    </Link>
  )
}

export function Nav() {
  const cart = useCart()
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const location = useLocation()

  useEffect(() => setOpen(false), [location])
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <>
      <div className="flex items-center justify-center bg-fg px-4 py-2 text-center text-[11.5px] leading-snug text-bg sm:h-9 sm:py-0 sm:text-[12.5px] sm:leading-normal">
        Free shipping on {money(FREE_SHIPPING_AT)}+ · {shops.length} shops, {brandStores.length} brands, one parcel
      </div>
      <header className={cx('sticky top-0 z-40 transition-[background-color,box-shadow,border-color] duration-300', scrolled ? 'border-b border-line bg-bg/85 backdrop-blur-xl' : 'bg-bg')}>
        <div className="mx-auto grid h-16 max-w-[1280px] grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 sm:px-6 lg:px-8 2xl:max-w-[1440px]">
          <nav className="hidden items-center gap-1 lg:flex">
            {links.map((l) => {
              const active = l.to === location.pathname + location.search
              return (
                <NavLink
                  key={l.to}
                  to={l.to}
                  className={cx(
                    'relative inline-flex h-9 items-center rounded-[11px] px-3 text-[14px] transition-colors',
                    active ? 'text-fg' : 'text-muted hover:bg-surface-2 hover:text-fg',
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-active"
                      className="absolute inset-0 rounded-[11px] bg-surface-2"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    />
                  )}
                  <span className="relative">{l.label}</span>
                </NavLink>
              )
            })}
          </nav>
          <button type="button" aria-label="Menu" onClick={() => setOpen(true)} className="grid size-10 place-items-center rounded-control lg:hidden">
            <Menu className="size-5" />
          </button>

          <Logo />

          <div className="flex items-center justify-end gap-1">
            <SearchBar className="hidden sm:flex" />
            <Link to="/shop" aria-label="Search products" className="grid size-10 place-items-center rounded-control text-muted transition-colors hover:bg-surface-2 hover:text-fg sm:hidden">
              <Search className="size-5" />
            </Link>
            <Link to="/marketplace" className="hidden h-9 items-center rounded-[11px] px-3 text-[14px] text-muted transition-colors hover:bg-surface-2 hover:text-fg sm:inline-flex lg:hidden">
              Shops
            </Link>
            <button
              type="button"
              aria-label={`Bag, ${cart.count} items`}
              onClick={() => cart.setOpen(true)}
              className="relative inline-flex h-10 items-center gap-2 rounded-control px-3 text-[14px] transition-colors hover:bg-surface-2"
            >
              <ShoppingBag className="size-5" />
              <span className="hidden sm:inline">Bag</span>
              <AnimatePresence>
                {cart.count > 0 && (
                  <motion.span
                    key={cart.count}
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.6, opacity: 0 }}
                    className="round grid min-w-5 place-items-center rounded-full bg-fg px-1.5 text-[11px] font-semibold tabular-nums text-bg"
                  >
                    {cart.count}
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-50 bg-fg/30 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)}>
            <motion.nav
              initial={{ x: -24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -24, opacity: 0 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-y-2 left-2 flex w-[calc(100vw-16px)] max-w-[320px] flex-col rounded-dialog bg-bg p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-drawer"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <Logo />
                <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="grid size-10 place-items-center rounded-control hover:bg-surface-2">
                  <X className="size-5" />
                </button>
              </div>
              <ul className="mt-8 flex flex-col gap-1">
                {links.map((l, i) => (
                  <motion.li
                    key={l.to}
                    initial={{ opacity: 0, x: -14 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.4, delay: 0.08 + i * 0.045, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <Link to={l.to} className="flex h-12 items-center rounded-control px-3 font-display text-[28px] transition-colors hover:bg-surface-2">
                      {l.label}
                    </Link>
                  </motion.li>
                ))}
              </ul>
            </motion.nav>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
