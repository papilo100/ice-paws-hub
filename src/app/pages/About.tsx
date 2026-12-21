import { animate, useInView, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

import { shops } from '../../data/products'
import { states, FREE_SHIPPING_AT, storeLocation } from '../../data/shipping'
import { SocialOrderNote } from '../components/SocialLinks'
import { ButtonLink, Container, Reveal } from '../components/ui'
import { money } from '../lib/cart'

export function About() {
  return (
    <Container className="pt-10 sm:pt-16">
      <div className="max-w-3xl">
        <p className="text-[14px] text-muted">The marketplace</p>
        <h1 className="font-display mt-3 text-balance text-[34px] leading-[1.02] sm:text-[52px] lg:text-[68px]">A corner shop for every animal in the house</h1>
      </div>
      <Reveal className="image-frame mt-12 aspect-[16/9] rounded-[32px]">
        <img src="/images/lookbook.jpg" alt="A border collie resting on a woven rug beside a ceramic bowl in a sunlit room" className="size-full object-cover" />
      </Reveal>
      <div className="mt-16 grid gap-12 lg:grid-cols-[1fr_2fr]">
        <Reveal>
          <p className="font-display text-[25px] leading-[1.15] sm:text-[32px]">We started in 2019 with one shelf of dog beds and a spreadsheet of people we trusted.</p>
        </Reveal>
        <Reveal delay={0.1} className="flex flex-col gap-5 text-[17px] leading-relaxed text-muted">
          <p>
            Ice Paw’s Hub is a marketplace rather than a warehouse. Eight independent pet shops sell through this site, each of them run by people who keep the animals they sell for. We found them the way anyone does: by asking around at the vet, the park and the pet shop on the corner.
          </p>
          <p>
            When you order from several shops, they send their parcels to us. We open them, check that the bed is the bed and the hay is this season&rsquo;s hay, and pack everything into one delivery. That is why free shipping starts at a single threshold instead of five.
          </p>
          <p>
            Orders are packed by two people in our own unit, with a note in every box if you ask for one. If something is wrong, write to us and a person — not a form — will answer.
          </p>
          <ButtonLink to="/marketplace" className="mt-2 self-start">
            Meet the shops
          </ButtonLink>
        </Reveal>
      </div>

      <div className="mt-16 grid gap-10 border-t border-line pt-10 sm:mt-20 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-[26px] leading-[1.1] sm:text-[34px] lg:text-[36px]">Selling on Ice Paw’s Hub</h2>
          <p className="mt-4 text-[16px] leading-relaxed text-muted">
            We onboard a handful of shops a year. If you make something for animals and can keep up with a few hundred orders a month, we would like to see it. Shops set their own prices and keep their own stock; we handle the checkout, the packing and the delivery.
          </p>
          <p className="mt-4 text-[16px] leading-relaxed text-muted">
            In this demo, &ldquo;sell with us&rdquo; is a placeholder — there is no application form or seller dashboard yet.
          </p>
        </div>
        <div>
          <h2 className="font-display text-[26px] leading-[1.1] sm:text-[34px] lg:text-[36px]">Shipping and returns</h2>
          <ul className="mt-4 flex flex-col gap-3 text-[15px] leading-relaxed text-muted">
            <li>
              Standard delivery is 3 to 5 business days and free on orders of {money(FREE_SHIPPING_AT)} or more. Express is 1 to 2 days for {money(14950)}.
            </li>
            <li>We deliver to {states.length} states in {storeLocation.country}. Duties are not charged at checkout in this demo.</li>
            <li>Returns are accepted within 30 days, unopened food and litter aside.</li>
            <li>Each order gets a reference and a tracking number, shown on the confirmation page.</li>
          </ul>
        </div>
      </div>

      <SocialOrderNote className="mt-16" />

      <dl className="mt-20 grid gap-8 border-t border-line pt-10 sm:grid-cols-3">
        {[
          { label: 'Shops', value: shops.length },
          { label: 'Parcels packed', value: 0 },
          { label: 'Repeat customers', value: 0, suffix: '%' },
        ].map((stat) => (
          <Stat key={stat.label} {...stat} />
        ))}
      </dl>
    </Container>
  )
}

// Counts up the first time the number scrolls into view.
function Stat({ label, value, suffix }: { label: string; value: number; suffix?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true, margin: '0px 0px -12% 0px' })
  const reduceMotion = useReducedMotion()
  const [shown, setShown] = useState(0)

  useEffect(() => {
    if (!inView) return
    if (reduceMotion) {
      setShown(value)
      return
    }
    const animation = animate(0, value, {
      duration: 1.2,
      ease: [0.22, 1, 0.36, 1] as const,
      onUpdate: (latest) => setShown(Math.round(latest)),
    })
    return () => animation.stop()
  }, [inView, value, reduceMotion])

  return (
    <div ref={ref}>
      <dt className="text-[14px] text-muted">{label}</dt>
      <dd className="font-display mt-2 text-[48px] leading-none tabular-nums">
        {shown}
        {suffix}
      </dd>
    </div>
  )
}
