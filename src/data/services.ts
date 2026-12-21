// Boarding and grooming are services, not products: they are booked by enquiry,
// so the site lists what the shop offers and takes a request rather than a cart.

import { storeLocation } from './shipping'

export type ServiceKind = 'boarding' | 'grooming'

export interface CareService {
  key: string
  kind: ServiceKind
  name: string
  blurb: string
  price: number
  unit: string
  includes: string[]
}

export const serviceKinds: { key: ServiceKind; label: string; note: string }[] = [
  { key: 'boarding', label: 'Boarding', note: 'Overnight stays, drop-off from 8am and collection until 6pm.' },
  { key: 'grooming', label: 'Grooming', note: 'Bath, brush, clip and nails by appointment, seven days a week.' },
]

export const careServices: CareService[] = [
  {
    key: 'dog-boarding',
    kind: 'boarding',
    name: 'Dog boarding',
    blurb: 'A private kennel, two walks a day and your own bedding and food.',
    price: 34000,
    unit: 'per night',
    includes: ['Private indoor kennel with an outdoor run', 'Two walks a day, plus play time', 'Your food and bedding, or ours'],
  },
  {
    key: 'cat-suites',
    kind: 'boarding',
    name: 'Cat suites',
    blurb: 'A quiet room away from the dogs, with a window shelf and a scratch post.',
    price: 22000,
    unit: 'per night',
    includes: ['Separate cat room, no dog noise', 'Litter changed twice a day', 'Daily play and grooming check'],
  },
  {
    key: 'small-pet-boarding',
    kind: 'boarding',
    name: 'Small pet boarding',
    blurb: 'Rabbits, guinea pigs, hamsters and birds, in their own cage.',
    price: 12000,
    unit: 'per night',
    includes: ['Your cage, set up the way they know', 'Fresh hay and greens daily', 'Quiet corner of the shop, away from the door'],
  },
  {
    key: 'full-groom',
    kind: 'grooming',
    name: 'Full groom, dogs',
    blurb: 'Bath, dry, clip or trim, nails and ears — about two hours.',
    price: 58000,
    unit: 'per dog',
    includes: ['Shampoo matched to the coat', 'Clip or scissor trim to your shape', 'Nails, ears and a final brush out'],
  },
  {
    key: 'bath-brush',
    kind: 'grooming',
    name: 'Bath and brush',
    blurb: 'A warm bath, a proper dry and a full brush out. No clippers.',
    price: 32000,
    unit: 'per dog',
    includes: ['Warm bath and towel dry', 'De-shedding brush out', 'Nails trimmed on request'],
  },
  {
    key: 'cat-groom',
    kind: 'grooming',
    name: 'Cat groom',
    blurb: 'A gentle comb-out, nails and a mat check. No sedation, ever.',
    price: 65000,
    unit: 'per cat',
    includes: ['Calm, hands-on handling only', 'Comb-out and mat removal', 'Nails and ear check'],
  },
]

export const petTypes = ['Dog', 'Cat', 'Small pet', 'Bird', 'Other'] as const

export const careDetails = {
  address: `${storeLocation.address}, ${storeLocation.city}, ${storeLocation.country}`,
  hours: 'Drop-off 8am to 11am · collection until 6pm, seven days a week',
  reply: 'We answer every enquiry within one working day, by email or phone.',
  vaccination: 'Dogs and cats need their vaccination card with them on the first stay or groom.',
}
