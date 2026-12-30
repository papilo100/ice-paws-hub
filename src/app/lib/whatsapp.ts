import { money } from './cart'
import { socialAccounts } from '../../data/social'
import type { Product } from '../../data/products'

export type WhatsAppCartItem = { product: Product; option?: string; quantity: number }

/** Builds a WhatsApp link that opens a chat with the shop and pre-fills the customer's bag. Returns null when no WhatsApp number is configured or the bag is empty. */
export function whatsappOrderUrl(items: WhatsAppCartItem[], subtotal: number) {
  const account = socialAccounts.find((entry) => entry.key === 'whatsapp')
  const base = account?.url?.trim()
  if (!base || items.length === 0) return null

  const lines = items.map((item) => {
    const option = item.option ? ` (${item.option})` : ''
    return `- ${item.product.name}${option} x${item.quantity}`
  })

  const text = `Hello Ice Paw's Hub! I would like to order:\n${lines.join('\n')}\n\nSubtotal: ${money(subtotal)}\nPlease confirm stock and delivery.`
  const separator = base.includes('?') ? '&' : '?'
  return `${base}${separator}text=${encodeURIComponent(text)}`
}