import { ArrowRight, BadgeCheck, MapPin, Star } from 'lucide-react'
import { Link } from 'react-router'

import { brandStores, shops } from '../../data/products'
import { useCatalogue } from '../lib/catalogue'
import { ProductCard } from '../components/ProductCard'
import { ButtonLink, Container, Reveal } from '../components/ui'

const initials = (name: string) =>
  name
    .split(' ')
    .filter((word) => word !== '&' && word !== 'and')
    .slice(0, 2)
    .map((word) => word[0])
    .join('')

export function Marketplace() {
  const { products } = useCatalogue()
  const productsBySeller = (slug: string) => products.filter((p) => p.seller === slug)
  return (
    <Container className="pt-10 sm:pt-14">
      <header className="max-w-3xl">
        <p className="text-[14px] text-muted">The marketplace</p>
        <h1 className="font-display mt-2 text-balance text-[34px] leading-[1.02] sm:text-[52px] lg:text-[66px]">Small shops and big brands, one basket</h1>
        <p className="mt-5 text-pretty text-[17px] leading-relaxed text-muted">
          {shops.length} independent shops and {brandStores.length} brand stores, all selling here directly. Add a sack of Royal Canin and a hand-sewn bed to the same basket: we collect them, check them, and send one parcel to your destination. Pick whatever you like — the bag adds up the goods and the shipping fee, and the invoice is on the confirmation.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <ButtonLink to="/shop">
            Shop everything
            <ArrowRight />
          </ButtonLink>
          <ButtonLink to="/shop?department=food" variant="secondary">
            Start with food
          </ButtonLink>
        </div>
      </header>

      <section id="brands" className="mt-16 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line pt-8">
          <div>
            <p className="text-[14px] text-muted">Brand stores</p>
            <h2 className="font-display mt-2 text-[26px] sm:text-[34px] lg:text-[44px]">The brands you already buy</h2>
          </div>
          <p className="max-w-sm text-[14px] leading-relaxed text-muted">Sold and shipped by the brand itself, with the full range rather than whatever a shelf has room for.</p>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {brandStores.map((brand, i) => {
            const count = productsBySeller(brand.slug).length
            return (
              <Reveal key={brand.slug} delay={(i % 3) * 0.05}>
                <Link
                  to={`/shop?brand=${brand.slug}`}
                  className="group flex h-full flex-col rounded-card border border-line bg-surface p-5 transition-colors hover:border-fg"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-display grid size-11 shrink-0 place-items-center rounded-[14px] bg-surface-2 text-[16px]">{initials(brand.name)}</span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-[16px] font-medium">
                        {brand.name}
                        <BadgeCheck className="size-3.5 shrink-0 text-accent" />
                      </p>
                      <p className="truncate text-[12.5px] text-muted">{brand.city}</p>
                    </div>
                  </div>
                  <p className="mt-3 flex-1 text-[13.5px] leading-relaxed text-muted">{brand.blurb}</p>
                  <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[13px]">
                    <span className="inline-flex items-center gap-1.5 text-muted">
                      <Star className="size-3.5 fill-current" />
                      {brand.rating} · {count} {count === 1 ? 'product' : 'products'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[13px]">
                      Shop
                      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              </Reveal>
            )
          })}
        </div>
      </section>

      <section className="mt-20">
        <div className="border-t border-line pt-8">
          <p className="text-[14px] text-muted">Independent shops</p>
          <h2 className="font-display mt-2 text-[26px] sm:text-[34px] lg:text-[44px]">Run by people who keep the animals they sell for</h2>
        </div>
        <div className="mt-12 flex flex-col gap-16">
          {shops.map((seller, i) => {
            const list = productsBySeller(seller.slug)
            return (
              <Reveal key={seller.slug} delay={i === 0 ? 0 : 0.04} className="border-t border-line pt-8">
                <div className="flex flex-wrap items-start justify-between gap-5">
                  <div className="flex items-start gap-4">
                    <span className="font-display grid size-14 shrink-0 place-items-center rounded-[18px] bg-surface-2 text-[22px]">{initials(seller.name)}</span>
                    <div>
                      <h3 className="font-display text-[25px] leading-none sm:text-[32px]">{seller.name}</h3>
                      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="size-3.5" />
                          {seller.city}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Star className="size-3.5 fill-current" />
                          {seller.rating} · {list.length} {list.length === 1 ? 'product' : 'products'} · since {seller.since}
                        </span>
                      </p>
                      <p className="mt-2.5 max-w-md text-[14.5px] leading-relaxed text-muted">{seller.blurb}</p>
                    </div>
                  </div>
                  <Link
                    to={`/shop?seller=${seller.slug}`}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[12px] border border-line-strong px-4 text-[14px] transition-colors hover:border-fg"
                  >
                    Shop {seller.name}
                    <ArrowRight className="size-4" />
                  </Link>
                </div>
                <div className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 sm:gap-y-10 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
                  {list.map((product, index) => (
                    <ProductCard key={product.slug} product={product} index={index} priority={i === 0 && index < 2} />
                  ))}
                </div>
              </Reveal>
            )
          })}
        </div>
      </section>
    </Container>
  )
}
