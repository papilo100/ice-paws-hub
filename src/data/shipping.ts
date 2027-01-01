// Delivery rules shared by the checkout form and the Worker that accepts the
// order, so the price shown is the price charged.

export const FREE_SHIPPING_AT = 75000

// Delivery zones within Lagos. The fee is the standard delivery charge for that
// zone. Express adds a surcharge on top. Free shipping applies to standard
// deliveries in the home zone (Gbada) only.
export type DeliveryZone = { key: string; label: string; fee: number; home?: boolean }

export const deliveryZones: DeliveryZone[] = [
  { key: 'gbada', label: 'Gbada (store area)', fee: 6950, home: true },
  { key: 'ikeja', label: 'Ikeja', fee: 3500 },
  { key: 'yaba', label: 'Yaba / Surulere', fee: 4000 },
  { key: 'lekki', label: 'Lekki / Victoria Island', fee: 6000 },
  { key: 'mainland', label: 'Other Lagos mainland', fee: 4500 },
  { key: 'island', label: 'Other Lagos island', fee: 7000 },
]

export const deliveryZoneByKey = (key: string) => deliveryZones.find((z) => z.key === key) ?? deliveryZones[0]

export const EXPRESS_SURCHARGE = 8000

// The shop's home location. Change these values to move the store; the footer,
// services page and checkout all read them.
export const storeLocation = {
  address: 'Gbada',
  city: 'Lagos',
  state: 'Lagos',
  country: 'Nigeria',
}

export type DeliveryMethod = 'standard' | 'express'

export const deliveryMethods: { key: DeliveryMethod; label: string; blurb: string; price: number; days: number }[] = [
  { key: 'standard', label: 'Standard', blurb: '3 to 5 business days', price: 6950, days: 5 },
  { key: 'express', label: 'Express', blurb: '1 to 2 business days', price: 14950, days: 2 },
]

export const shippingCost = (subtotal: number, method: DeliveryMethod, zoneKey?: string) => {
  const zone = deliveryZoneByKey(zoneKey ?? 'gbada')
  if (method === 'standard') {
    if (zone.home && subtotal >= FREE_SHIPPING_AT) return 0
    return zone.fee
  }
  return zone.fee + EXPRESS_SURCHARGE
}

export type Fulfilment = 'delivery' | 'pickup'

// Collecting is free: nothing is packed into a courier parcel.
export const orderShipping = (subtotal: number, fulfilment: Fulfilment, method: DeliveryMethod, zoneKey?: string) =>
  fulfilment === 'pickup' ? 0 : shippingCost(subtotal, method, zoneKey)

export interface PickupPoint {
  key: string
  name: string
  address: string
  hours: string
}

// One store for now. Add more branches here when they open.
export const pickupPoints: PickupPoint[] = [
  { key: 'gbada', name: 'Ice Paw’s Hub', address: 'Gbada, Lagos, Nigeria', hours: 'Mon to Sat, 9am to 6pm' },
]

export type PaymentMethod = 'card' | 'transfer'

export const paymentMethods: { key: PaymentMethod; label: string; blurb: string }[] = [
  { key: 'card', label: 'Pay online', blurb: 'Pay in Naira with card, bank or USSD on Paystack’s secure page.' },
  { key: 'transfer', label: 'Bank transfer', blurb: 'Transfer to our account and we pack it once it clears.' },
]

// Demo account. Replace with your own bank details before taking real orders.
export const bankDetails = {
  accountName: 'Ice Paw’s Hub Ltd',
  bank: 'First Paw Bank',
  accountNumber: '0123456789',
}

// The states the courier covers. The shop, its prices and its pickup points are
// all in Nigeria, so the checkout only offers Nigerian destinations.
export const states = [
  'Lagos',
  'Abuja (FCT)',
  'Ogun',
  'Oyo',
  'Rivers',
  'Delta',
  'Edo',
  'Anambra',
  'Enugu',
  'Kano',
  'Kaduna',
  'Plateau',
  'Akwa Ibom',
]
