// The shape of an order placed on the storefront. The Worker saves this to D1 so
// the admin desk and the till can read online orders from any device.

import type { Product } from './products'
import type { DeliveryMethod, Fulfilment, PaymentMethod, PickupPoint } from './shipping'

export interface Destination {
  name: string
  address: string
  city: string
  region: string
  postcode: string
  state: string
  phone: string
}

export type OrderStatus = 'pending' | 'paid' | 'packed' | 'shipped' | 'delivered' | 'cancelled'

export interface OrderSummary {
  status?: OrderStatus
  statusUpdatedAt?: string
  reference: string
  email: string
  items: { slug: string; option?: string; quantity: number; product: Product }[]
  subtotal: number
  shipping: number
  total: number
  fulfilment: Fulfilment
  pickup?: PickupPoint
  method: DeliveryMethod
  deliveryZone?: string
  payment: PaymentMethod
  destination: Destination
  carrier: string
  tracking: string
  rider?: { name: string; phone: string; trackingUrl: string }
  eta: string
  placedAt: string
}
