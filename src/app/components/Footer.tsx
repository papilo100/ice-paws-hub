import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'

import { brandStores, shops } from '../../data/products'
import { storeLocation } from '../../data/shipping'
import { Container, inputClass, Reveal } from './ui'
import { Logo } from './Nav'
import { SocialLinks } from './SocialLinks'

const columns = [
  { title: 'Shop', links: [['Everything', '/shop'], ['Food & feed', '/shop?department=food'], ['Treats', '/shop?department=treats'], ['Toiletries', '/shop?department=toiletries'], ['Toys', '/shop?department=toys'], ['Accessories', '/shop?department=accessories'], ['Health & care', '/shop?department=health'], ['Habitats', '/shop?department=habitats']] },
  { title: 'Marketplace', links: [['Brand stores', '/marketplace#brands'], ['Independent shops', '/marketplace'], ['Sell with us', '/about'], ['Shipping', '/about']] },
  { title: 'Help', links: [['Boarding & grooming', '/services'], ['Order help', '/about'], ['Returns', '/about'], ['Care guides', '/about'], ['Contact', '/about']] },
]

export function Footer() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setState('sending')
    try {
      const response = await fetch('/api/newsletter', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) })
      setState(response.ok ? 'done' : 'error')
    } catch {
      setState('error')
    }
  }

  return (
    <footer className="mt-24 border-t border-line">
      <Container className="py-12 sm:py-16">
        <div className="grid gap-12 lg:grid-cols-[1.3fr_1fr]">
          <div className="max-w-md">
            <h2 className="font-display text-[27px] leading-[1.08] sm:text-[36px]">New arrivals from the shops, once a month</h2>
            <p className="mt-3 text-[15px] text-muted">Beds, bowls and the odd treat. This demo does not save addresses or send email.</p>
            <AnimatePresence mode="wait" initial={false}>
              {state === 'done' ? (
                <motion.p
                  key="done"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="mt-6 inline-flex h-12 items-center rounded-control bg-surface-2 px-5 text-[15px]"
                >
                  Demo complete. No subscription was saved.
                </motion.p>
              ) : (
                <motion.form
                  key="form"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  onSubmit={submit}
                  className="mt-6 flex gap-2"
                >
                  <label className="sr-only" htmlFor="newsletter">
                    Email
                  </label>
                  <input id="newsletter" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputClass} />
                  <button type="submit" aria-label="Subscribe" disabled={state === 'sending'} className="grid size-12 shrink-0 place-items-center rounded-control bg-fg text-bg transition-colors hover:bg-[#33302b] active:scale-95">
                    <ArrowRight className="size-4" />
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
            {state === 'error' && <p className="mt-2 text-[13px] text-accent">Could not submit. Check your email and try again.</p>}
          </div>
          <Reveal delay={0.1} className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3">
            {columns.map((col) => (
              <div key={col.title}>
                <p className="text-[13px] font-medium">{col.title}</p>
                <ul className="mt-4 flex flex-col gap-2.5">
                  {col.links.map(([label, to]) => (
                    <li key={label}>
                      <Link to={to} className="text-[14px] text-muted transition-colors hover:text-fg">
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Reveal>
        </div>
        <div className="mt-16 flex flex-col-reverse items-start justify-between gap-4 border-t border-line pt-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-[13px] text-faint">
              © {new Date().getFullYear()} Ice Paw’s Hub. Pet supplies from {shops.length} shops and {brandStores.length} brands.
            </p>
            <p className="mt-1 text-[13px] text-faint">
              {storeLocation.address}, {storeLocation.city}, {storeLocation.country}
            </p>
            <p className="mt-2 max-w-md text-[12px] leading-relaxed text-faint">
              Product photos are real packshots from the brands’ retailer listings; the rest of the imagery is placeholder. Swap in your own shoot before launch.
            </p>
            <nav className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-muted">
              <Link to="/shop" className="transition-colors hover:text-fg">
                Shop
              </Link>
              <Link to="/checkout" className="transition-colors hover:text-fg">
                Checkout &amp; payment
              </Link>
              <Link to="/staff" className="transition-colors hover:text-fg">
                Staff &amp; till
              </Link>
            </nav>
            <SocialLinks className="mt-3" />
          </div>
          <Logo className="text-muted" />
        </div>
      </Container>
    </footer>
  )
}
