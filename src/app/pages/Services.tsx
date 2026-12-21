import { Check, Clock, MapPin, Scissors, Sparkles } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'

import { careDetails, careServices, petTypes, serviceKinds } from '../../data/services'
import { Button, Container, inputClass, Reveal } from '../components/ui'
import { cx } from '../lib/cx'
import { money } from '../lib/cart'

const textareaClass =
  'w-full rounded-control border border-line-strong bg-surface px-4 py-3 text-[15px] text-fg placeholder:text-faint transition-colors focus:border-fg focus:outline-none'

function Field({ label, children, className, hint }: { label: string; children: ReactNode; className?: string; hint?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-[13px] font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12.5px] text-faint">{hint}</span>}
    </label>
  )
}

export function Services() {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    service: careServices[0].key,
    petName: '',
    petType: 'Dog' as string,
    startDate: '',
    endDate: '',
    notes: '',
  })
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')
  const [reference, setReference] = useState('')

  const chosen = careServices.find((service) => service.key === form.service) ?? careServices[0]
  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setState('sending')
    setError('')
    try {
      const response = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(form),
      })
      const body = (await response.json()) as { reference?: string; error?: string }
      if (!response.ok || !body.reference) throw new Error(body.error ?? 'Could not send the enquiry.')
      setReference(body.reference)
      setState('done')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the enquiry.')
      setState('error')
    }
  }

  return (
    <Container className="pt-10 sm:pt-16">
      <div className="max-w-3xl">
        <p className="text-[14px] text-muted">Boarding &amp; grooming</p>
        <h1 className="font-display mt-3 text-balance text-[34px] leading-[1.02] sm:text-[52px] lg:text-[68px]">A place for them to stay, and a bath before they come home</h1>
        <p className="mt-5 text-[17px] leading-relaxed text-muted">
          Boarding and grooming run out of the shop at {careDetails.address}, not the warehouse. Send an enquiry with the dates you need and we will write back
          to confirm a place — enquiries are not bookings, so nothing is charged until we have spoken.
        </p>
      </div>

      {/* The notice: where, when, and how enquiries work */}
      <Reveal className="mt-10 rounded-[28px] border border-line bg-surface p-6 sm:p-8">
        <div className="grid gap-6 sm:grid-cols-3">
          {[
            { icon: MapPin, title: 'Where', body: careDetails.address },
            { icon: Clock, title: 'Open', body: careDetails.hours },
            { icon: Sparkles, title: 'Enquiries', body: careDetails.reply },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-surface-2">
                <Icon className="size-4" />
              </span>
              <div>
                <p className="text-[13px] font-medium">{title}</p>
                <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{body}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-6 border-t border-line pt-5 text-[13.5px] leading-relaxed text-muted">{careDetails.vaccination}</p>
      </Reveal>

      <div className="mt-16 grid gap-12 lg:grid-cols-[1fr_440px] lg:gap-16">
        {/* What is on offer */}
        <div id="services" className="order-2 scroll-mt-28 lg:order-1">
          {serviceKinds.map((kind) => (
            <section key={kind.key} className="mb-12 last:mb-0">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-[12px] border border-line-strong">
                  {kind.key === 'grooming' ? <Scissors className="size-4" /> : <Sparkles className="size-4" />}
                </span>
                <div>
                  <h2 className="font-display text-[26px] leading-none sm:text-[30px]">{kind.label}</h2>
                  <p className="mt-1 text-[13.5px] text-muted">{kind.note}</p>
                </div>
              </div>

              <ul className="mt-6 flex flex-col gap-4">
                {careServices
                  .filter((service) => service.kind === kind.key)
                  .map((service, i) => (
                    <Reveal key={service.key} delay={i * 0.05}>
                      <li className="rounded-[22px] border border-line bg-surface p-5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="text-[16px] font-medium">{service.name}</h3>
                          <p className="text-[15px] tabular-nums">
                            {money(service.price)} <span className="text-[13px] text-muted">{service.unit}</span>
                          </p>
                        </div>
                        <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{service.blurb}</p>
                        <ul className="mt-3 flex flex-col gap-1.5">
                          {service.includes.map((line) => (
                            <li key={line} className="flex items-start gap-2 text-[13.5px] text-muted">
                              <Check className="mt-0.5 size-3.5 shrink-0 text-fg" />
                              {line}
                            </li>
                          ))}
                        </ul>
                      </li>
                    </Reveal>
                  ))}
              </ul>
            </section>
          ))}
        </div>

        {/* Enquiry form */}
        <aside className="order-1 lg:order-2 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-card border border-line bg-surface p-6">
            {state === 'done' ? (
              <div>
                <span className="grid size-11 place-items-center rounded-full bg-fg text-bg">
                  <Check className="size-5" />
                </span>
                <h2 className="font-display mt-4 text-[30px] leading-none">Enquiry sent</h2>
                <p className="mt-3 text-[14.5px] leading-relaxed text-muted">
                  Thanks {form.name.split(' ')[0] || 'so much'}. Your reference is <span className="font-medium text-fg">{reference}</span>. We will reply to{' '}
                  {form.email} within one working day with availability for {chosen.name.toLowerCase()}.
                </p>
                <p className="mt-3 rounded-card border border-line bg-surface-2/60 p-3.5 text-[13px] leading-relaxed text-muted">
                  Your enquiry is saved for the shop team. It is not a booking, so nothing is charged until we confirm the dates.
                </p>
                <Button
                  variant="secondary"
                  className="mt-5 w-full"
                  onClick={() => {
                    setState('idle')
                    setReference('')
                    setForm((current) => ({ ...current, notes: '', startDate: '', endDate: '' }))
                  }}
                >
                  Send another enquiry
                </Button>
              </div>
            ) : (
              <form onSubmit={submit} className="flex flex-col gap-4">
                <div>
                  <h2 className="text-[17px] font-medium">Ask about a place</h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">Tell us who is coming, what they need and roughly when.</p>
                </div>

                <Field label="Your name">
                  <input required className={inputClass} value={form.name} onChange={(e) => set('name')(e.target.value)} autoComplete="name" placeholder="Sam Reed" />
                </Field>
                <Field label="Email">
                  <input
                    type="email"
                    required
                    className={inputClass}
                    value={form.email}
                    onChange={(e) => set('email')(e.target.value)}
                    autoComplete="email"
                    placeholder="you@example.com"
                  />
                </Field>
                <Field label="Phone" hint="Optional, if you would rather we call.">
                  <input type="tel" className={inputClass} value={form.phone} onChange={(e) => set('phone')(e.target.value)} autoComplete="tel" placeholder="0803 555 0138" />
                </Field>

                <Field label="Service">
                  <select required className={inputClass} value={form.service} onChange={(e) => set('service')(e.target.value)}>
                    {serviceKinds.map((kind) => (
                      <optgroup key={kind.key} label={kind.label}>
                        {careServices
                          .filter((service) => service.kind === kind.key)
                          .map((service) => (
                            <option key={service.key} value={service.key}>
                              {service.name} — {money(service.price)} {service.unit}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </Field>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Pet's name">
                    <input required className={inputClass} value={form.petName} onChange={(e) => set('petName')(e.target.value)} placeholder="Biscuit" />
                  </Field>
                  <Field label="Pet">
                    <select className={inputClass} value={form.petType} onChange={(e) => set('petType')(e.target.value)}>
                      {petTypes.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Preferred date">
                    <input type="date" className={inputClass} value={form.startDate} onChange={(e) => set('startDate')(e.target.value)} />
                  </Field>
                  <Field label="Collection">
                    <input type="date" className={inputClass} value={form.endDate} onChange={(e) => set('endDate')(e.target.value)} />
                  </Field>
                </div>

                <Field label="Anything we should know?" hint="Nerves, allergies, an old knee — the more we know, the better the stay.">
                  <textarea
                    rows={3}
                    maxLength={500}
                    className={textareaClass}
                    value={form.notes}
                    onChange={(e) => set('notes')(e.target.value)}
                    placeholder="Biscuit is nervous around other dogs and needs her own food."
                  />
                </Field>

                {state === 'error' && <p className="text-[13.5px] text-accent">{error}</p>}
                <Button type="submit" size="lg" loading={state === 'sending'} className="w-full">
                  Send enquiry
                </Button>
                <p className="text-[12.5px] leading-relaxed text-faint">
                  An enquiry holds nothing: we confirm dates and price first, and the vaccination card comes with them on the day.
                </p>
              </form>
            )}
          </div>
        </aside>
      </div>
    </Container>
  )
}
