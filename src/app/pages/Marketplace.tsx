import { ArrowRight, BadgeCheck, Star } from 'lucide-react'
import { Link } from 'react-router'

import { brandStores } from '../../data/products'
import { useCatalogue } from '../lib/catalogue'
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
        <p className="text-[14px] text-muted">Our brands</p>
        <h1 className="font-display mt-2 text-balance text-[34px] leading-[1.02] sm:text-[52px] lg:text-[66px]">Trusted brands, one store</h1>
        <p className="mt-5 text-pretty text-[17px] leading-relaxed text-muted">
          {brandStores.length} brands, all sold from our store in Gbada, Lagos. Pick whatever you like — we pack everything into one parcel and the invoice is on the confirmation.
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


    </Container>
  )
}
