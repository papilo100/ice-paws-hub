import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'

import { CartDrawer } from './components/CartDrawer'
import { ChatBot } from './components/ChatBot'
import { Footer } from './components/Footer'
import { Nav } from './components/Nav'
import { CartProvider } from './lib/cart'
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
function Storefront() {
  return (
    <>
      <ScrollToTop />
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
