import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router'

import { CartDrawer } from './components/CartDrawer'
import { ChatBot } from './components/ChatBot'
import { Footer } from './components/Footer'
import { Nav } from './components/Nav'
import { CartProvider, useCart } from './lib/cart'
import { RequireRole, SessionProvider } from './lib/session'
import { About } from './pages/About'
import { Admin } from './pages/Admin'
import { Checkout, OrderConfirmed } from './pages/Checkout'
import { Home } from './pages/Home'
import { Marketplace } from './pages/Marketplace'
import { Pos } from './pages/Pos'
import { Product } from './pages/Product'
import { Services } from './pages/Services'
import { Shop } from './pages/Shop'
import { StaffLogin } from './pages/StaffLogin'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])
  return null
}

function Pages() {
  const location = useLocation()
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.main
        key={location.pathname}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="min-h-[70vh]"
      >
        <Routes location={location}>
          <Route index element={<Home />} />
          <Route path="shop" element={<Shop />} />
          <Route path="marketplace" element={<Marketplace />} />
          <Route path="product/:slug" element={<Product />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="order/:reference" element={<OrderConfirmed />} />
          <Route path="about" element={<About />} />
          <Route path="services" element={<Services />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </motion.main>
    </AnimatePresence>
  )
}

/** The customer's shop: nav, pages, footer and the bag drawer. */
function BagRestore() {
  const cart = useCart()
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    const token = searchParams.get('bag')
    if (!token) return
    let alive = true
    fetch(`/api/bags/abandoned/${encodeURIComponent(token)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((value: unknown) => {
        if (!alive) return
        const body = value && typeof value === 'object' ? (value as { items?: { slug: string; option?: string; quantity: number }[] }) : null
        if (body?.items?.length) cart.restore(body.items)
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev)
            next.delete('bag')
            return next
          },
          { replace: true },
        )
        fetch(`/api/bags/abandoned/${encodeURIComponent(token)}`, { method: 'DELETE' }).catch(() => {})
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [cart, searchParams, setSearchParams])
  return null
}

function Storefront() {
  return (
    <>
      <ScrollToTop />
      <BagRestore />
      <Nav />
      <Pages />
      <Footer />
      <CartDrawer />
      <ChatBot />
    </>
  )
}

export function App() {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
      <BrowserRouter>
        <SessionProvider>
          <CartProvider>
            <Routes>
              <Route path="/staff" element={<StaffLogin />} />
              <Route
                path="/pos"
                element={
                  <RequireRole allow={['admin', 'cashier']}>
                    <Pos />
                  </RequireRole>
                }
              />
              <Route
                path="/admin"
                element={
                  <RequireRole allow={['admin']}>
                    <Admin />
                  </RequireRole>
                }
              />
              <Route path="*" element={<Storefront />} />
            </Routes>
          </CartProvider>
        </SessionProvider>
      </BrowserRouter>
    </MotionConfig>
  )
}
