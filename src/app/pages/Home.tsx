import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { ArrowRight, PackageCheck, RefreshCcw, Truck } from 'lucide-react'
import { useRef } from 'react'
import { Link } from 'react-router'

import { brandNames, brandStores, categories, departments, homeFrames, shops } from '../../data/products'
import { useCatalogue } from '../lib/catalogue'
import { money } from '../lib/cart'
import { FREE_SHIPPING_AT } from '../../data/shipping'
import { ProductCard } from '../components/ProductCard'
import { SearchBar } from '../components/SearchBar'
import { Shelf } from '../components/Shelf'
import { ButtonLink, Container, Reveal, SectionTitle } from '../components/ui'

const ease = [0.22, 1, 0.36, 1] as const

export function Home() {
  const { products } = useCatalogue()
  const newArrivals = products.filter((p) => p.badge === 'New').slice(0, 4)
  const featured = products.filter((p) => p.featured)
  const heroRef = useRef<HTMLDivElement>(null)
  // The hero image drifts a little slower than the page as it scrolls away.
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  // Percentage drift, so the image never slides out of its frame at any size:
  // the 1.12 scale leaves 6% of headroom on each side, the drift uses 4%.
  const parallax = useTransform(scrollYProgress, [0, 1], ['0%', '4%'])
  const reduceMotion = useReducedMotion()

  return (
    <>
      {/* Hero */}
      <section className="pt-10 sm:pt-16">
        <Container>
          <div className="grid items-end gap-10 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
            <div className="pb-4">
              <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }} className="text-[14px] text-muted">
                {shops.length} shops, {brandStores.length} brands, one basket
              </motion.p>
              <h1 className="font-display mt-4 text-[32px] leading-[1.02] sm:text-[54px] md:text-[68px] lg:text-[86px]">
                {['Everything for', 'the animals you love'].map((line, i) => (
                  <span key={line} className="block overflow-hidden pb-[0.18em] -mb-[0.18em]">
                    <motion.span className="block" initial={{ y: '100%' }} animate={{ y: 0 }} transition={{ duration: 0.9, delay: 0.1 + i * 0.12, ease }}>
                      {i === 1 ? (
                        <>
                          the <em className="italic text-accent">animals</em> you love
                        </>
                      ) : (
                        line
                      )}
                    </motion.span>
                  </span>
                ))}
              </h1>
              <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.45, ease }} className="mt-6 max-w-md text-[17px] leading-relaxed text-muted">
                Food, litter, shampoo, toys and the big brands you already trust. Order from as many shops as you like and we pack it into one parcel for your door.
              </motion.p>
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.55, ease }} className="mt-8 flex flex-col gap-3 sm:flex-row">
                <ButtonLink to="/shop" size="lg" className="w-full sm:w-auto">
                  Shop the marketplace
                  <ArrowRight />
                </ButtonLink>
                <ButtonLink to="/shop?department=food" size="lg" variant="secondary" className="w-full sm:w-auto">
                  Shop food
                </ButtonLink>
              </motion.div>
            </div>
            <motion.div
              ref={heroRef}
              initial={{ opacity: 0, scale: 0.97, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 1.1, delay: 0.2, ease }}
              className="image-frame relative aspect-[4/3] rounded-[32px] lg:aspect-[5/4]"
            >
              <motion.img
                src="/images/hero.jpg"
                alt="A puppy and a tabby cat resting together on a cream sofa in morning light"
                className="size-full object-cover"
                fetchPriority="high"
                style={reduceMotion ? undefined : { y: parallax, scale: 1.12 }}
              />
              <Link
                to="/product/cloud-nap-dog-bed"
                className="absolute bottom-4 left-4 flex items-center gap-3 rounded-[16px] bg-surface/90 py-2 pl-2 pr-4 text-[13px] shadow-soft backdrop-blur transition-colors hover:bg-surface"
              >
                <span className="image-frame size-10 rounded-[12px]">
                  <img src="/images/dog-bed.jpg" alt="" className="size-full object-cover" />
                </span>
                <span>
                  <span className="block font-medium">Cloud nap dog bed</span>
                  <span className="text-muted">{money(89000)} · Woof &amp; Weave</span>
                </span>
                <ArrowRight className="size-4 text-muted" />
              </Link>
            </motion.div>
          </div>
        </Container>
      </section>

      {/* Search */}
      <section className="pt-12 sm:pt-16">
        <Container>
          <SearchBar className="w-full max-w-xl" />
        </Container>
      </section>

      {/* Departments */}
      <section className="pt-6">
        <Container>
          <div className="flex flex-wrap items-center gap-2 border-y border-line py-5">
            <span className="mr-2 text-[13px] text-muted">Shop by department</span>
            {departments.map((d, i) => (
              <Reveal key={d.key} delay={i * 0.045} y={8} duration={0.5}>
                <Link
                  to={`/shop?department=${d.key}`}
                  className="inline-flex h-9 items-center rounded-[11px] border border-line-strong px-3.5 text-[13.5px] transition-colors hover:border-fg hover:bg-surface"
                >
                  {d.label}
                </Link>
              </Reveal>
            ))}
          </div>
        </Container>
      </section>

      {/* New arrivals */}
      <section className="pt-16 sm:pt-24 lg:pt-32">
        <Container>
          <Reveal>
            <SectionTitle
              eyebrow="Just in"
              title="New arrivals"
              action={
                <Link to="/shop" className="hidden items-center gap-1.5 text-[14px] text-muted transition-colors hover:text-fg sm:inline-flex">
                  View all
                  <ArrowRight className="size-4" />
                </Link>
              }
            />
          </Reveal>
          <div className="mt-10 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 sm:gap-y-10 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
            {newArrivals.map((p, i) => (
              <ProductCard key={p.slug} product={p} index={i} priority={i < 2} />
            ))}
          </div>
        </Container>
      </section>

      {/* Categories */}
      <section className="pt-16 sm:pt-24 lg:pt-32">
        <Container>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5 lg:gap-5">
            {categories.map((c, i) => (
              <Reveal key={c.key} delay={i * 0.06}>
                <Link to={`/shop?category=${c.key}`} className="group image-frame relative block aspect-[3/4] rounded-image">
                  <img src={c.image} alt={c.label} className="size-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]" />
                  <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2 rounded-[16px] bg-surface/90 p-3.5 backdrop-blur">
                    <div>
                      <p className="font-display text-[24px] leading-none">{c.label}</p>
                      <p className="mt-1 text-[12.5px] text-muted">{c.blurb}</p>
                    </div>
                    <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-fg text-bg transition-transform group-hover:translate-x-0.5">
                      <ArrowRight className="size-3.5" />
                    </span>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </Container>
      </section>

      {/* Category frames: four products from each shelf */}
      <section className="pt-16 sm:pt-24 lg:pt-32">
        <Container>
          <Reveal>
            <SectionTitle eyebrow="Shop by category" title="Four from each shelf" />
          </Reveal>
          <div className="mt-10 flex flex-col gap-4">
            {homeFrames.map((frame, i) => (
              <Reveal key={frame.key} delay={i * 0.06} className="rounded-[28px] border border-line bg-surface p-5 sm:p-6">
                <Shelf frame={frame} />
              </Reveal>
            ))}
          </div>
        </Container>
      </section>

      {/* Marketplace */}
      <section className="pt-16 sm:pt-24 lg:pt-32">
        <Container>
          <div className="grid items-center gap-10 rounded-[32px] bg-surface-2/60 p-5 sm:p-8 lg:grid-cols-2 lg:gap-16 lg:p-12">
            <Reveal className="image-frame aspect-[4/3] rounded-image">
              <img src="/images/lookbook.jpg" alt="A border collie resting on a woven rug beside a stoneware water bowl in a sunlit room" className="size-full object-cover" loading="lazy" />
            </Reveal>
            <Reveal delay={0.1} className="lg:pr-8">
              <p className="text-[14px] text-muted">The marketplace</p>
              <h2 className="font-display mt-3 text-balance text-[28px] leading-[1.05] sm:text-[42px] lg:text-[52px]">Small shops and big brands, one basket, and a person who checks every order</h2>
              <p className="mt-5 text-pretty text-[16px] leading-relaxed text-muted">
                Each shop runs its own small operation and ships to us. We check what arrives, pack it together and send it on — so a sack of kibble, a bag of litter and a hand-sewn bed turn up in the same box.
              </p>
              <div className="mt-7 flex flex-col gap-2">
                {shops.slice(0, 3).map((s) => (
                  <Link
                    key={s.slug}
                    to={`/shop?seller=${s.slug}`}
                    className="group flex items-center justify-between gap-4 rounded-[14px] border border-line bg-surface/70 px-4 py-3 transition-colors hover:border-fg"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium">{s.name}</span>
                      <span className="mt-0.5 block truncate text-[13px] text-muted">
                        {s.city} · {s.rating} ★ · since {s.since}
                      </span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
                  </Link>
                ))}
              </div>
              <ButtonLink to="/marketplace" variant="secondary" className="mt-7">
                Browse every shop and brand
              </ButtonLink>
            </Reveal>
          </div>
        </Container>
      </section>

      {/* Bestsellers */}
      <section className="pt-16 sm:pt-24 lg:pt-32">
        <Container>
          <Reveal>
            <SectionTitle eyebrow="Our picks" title="Featured products" />
          </Reveal>
          <div className="mt-10 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 sm:gap-y-10 md:grid-cols-3 lg:gap-x-6">
            {featured.slice(0, 6).map((p, i) => (
              <ProductCard key={p.slug} product={p} index={i} />
            ))}
          </div>
          <div className="mt-12 flex justify-center">
            <ButtonLink to="/shop" variant="secondary" size="lg">
              Shop everything
            </ButtonLink>
          </div>
        </Container>
      </section>

      {/* Brands */}
      <section className="pt-16 sm:pt-24 lg:pt-32">
        <Container>
          <Reveal>
            <div className="rounded-[28px] border border-line bg-surface px-6 py-8 sm:px-10">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-[14px] text-muted">Brand stores</p>
                  <h2 className="font-display mt-2 text-[24px] sm:text-[32px] lg:text-[40px]">The brands you already buy, sold direct</h2>
                </div>
                <Link to="/marketplace#brands" className="text-[14px] text-muted underline-offset-4 hover:text-fg hover:underline">
                  All {brandNames.length} brands
                </Link>
              </div>
              <motion.ul
                initial="hidden"
                whileInView="show"
                viewport={{ once: true, margin: '0px 0px -8% 0px' }}
                variants={{ hidden: {}, show: { transition: { staggerChildren: 0.035 } } }}
                className="mt-7 flex flex-wrap gap-x-6 gap-y-3"
              >
                {brandNames.map((name) => (
                  <motion.li
                    key={name}
                    variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}
                    className="font-display text-[21px] leading-none text-muted transition-colors hover:text-fg"
                  >
                    {name}
                  </motion.li>
                ))}
              </motion.ul>
            </div>
          </Reveal>
        </Container>
      </section>

      {/* Boarding & grooming notice */}
      <section className="pt-16 sm:pt-24 lg:pt-32">
        <Container>
          <Reveal>
            <div className="grid items-center gap-8 rounded-[32px] border border-line bg-surface-2/60 p-6 sm:p-10 lg:grid-cols-[1.3fr_1fr] lg:gap-14">
              <div>
                <p className="text-[13px] text-muted">Notice · Boarding &amp; grooming</p>
                <h2 className="font-display mt-2 text-balance text-[28px] leading-[1.05] sm:text-[36px] lg:text-[42px]">Going away, or just overdue a bath?</h2>
                <p className="mt-4 max-w-lg text-[16px] leading-relaxed text-muted">
                  We keep a small number of kennels and a groom room at the shop on Allen Avenue. Send us an enquiry with your dates and we will write back
                  with availability — no account, no card, nothing taken until we have spoken.
                </p>
                <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[14px]">
                  <span>Dog boarding <span className="text-muted">{money(34000)} a night</span></span>
                  <span>Cat suites <span className="text-muted">{money(22000)} a night</span></span>
                  <span>Full groom <span className="text-muted">{money(58000)}</span></span>
                </div>
                <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                  <ButtonLink to="/services">
                    Send a boarding or grooming enquiry
                    <ArrowRight />
                  </ButtonLink>
                  <ButtonLink to="/services#services" variant="secondary">
                    See prices
                  </ButtonLink>
                </div>
              </div>
              <Reveal delay={0.1} className="image-frame aspect-[4/3] rounded-image">
                <img
                  src="/images/hero.jpg"
                  alt="A relaxed dog and cat resting together indoors"
                  className="size-full object-cover"
                  loading="lazy"
                />
              </Reveal>
            </div>
          </Reveal>
        </Container>
      </section>

      {/* Promises */}
      <section className="pt-16 sm:pt-24 lg:pt-32">
        <Container>
          <ul className="grid gap-4 border-y border-line py-10 sm:grid-cols-3">
            {[
              { icon: Truck, title: `Free shipping on ${money(FREE_SHIPPING_AT)}+`, body: 'One parcel, even when it comes from several shops.' },
              { icon: RefreshCcw, title: '30 day returns', body: 'Unopened food aside, send it back and we refund it.' },
              { icon: PackageCheck, title: 'Checked by hand', body: 'Every order is packed and inspected before it leaves.' },
            ].map(({ icon: Icon, title, body }, i) => (
              <Reveal key={title} delay={i * 0.08}>
                <li className="flex items-start gap-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-surface-2 text-fg">
                    <Icon className="size-4.5" />
                  </span>
                  <div>
                    <p className="text-[15px] font-medium">{title}</p>
                    <p className="mt-0.5 text-[14px] text-muted">{body}</p>
                  </div>
                </li>
              </Reveal>
            ))}
          </ul>
        </Container>
      </section>
    </>
  )
}
