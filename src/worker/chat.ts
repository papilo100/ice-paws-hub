import { careDetails, careServices } from '../data/services'
import { FREE_SHIPPING_AT, deliveryMethods, paymentMethods, pickupPoints, states, storeLocation } from '../data/shipping'
import { sellers } from '../data/products'
import { liveCatalogue, productLines, searchProducts } from './paw-bot'
import type { CatalogueData } from './catalogue'

export type ChatRole = 'user' | 'assistant'

export interface ChatMessage {
  role: ChatRole
  content: string
}

export type ChatEnv = {
  ANTHROPIC_API_KEY?: string
  ANTHROPIC_MODEL?: string
}

export const CHAT_MODEL = 'claude-haiku-5-5'
export const MAX_CHAT_MESSAGES = 8
export const MAX_CHAT_CHARS = 500
export const CHAT_LIMIT = 20
export const CHAT_WINDOW_MS = 10 * 60 * 1000

export const anthropicKey = (env: ChatEnv | undefined) => env?.ANTHROPIC_API_KEY?.trim() ?? ''
export const chatEnabled = (env: ChatEnv | undefined) => Boolean(anthropicKey(env))
export const chatModel = (env: ChatEnv | undefined) => env?.ANTHROPIC_MODEL?.trim() || CHAT_MODEL

// Small in-memory throttle per Worker isolate. Enough for the first version
// without a database table; restarting the Worker clears it.
const usage = new Map<string, { count: number; resetAt: number }>()

export function allowChatMessage(client: string, now = Date.now()) {
  const current = usage.get(client)
  if (!current || current.resetAt <= now) {
    usage.set(client, { count: 1, resetAt: now + CHAT_WINDOW_MS })
    return true
  }
  if (current.count >= CHAT_LIMIT) return false
  current.count += 1
  return true
}

export function resetChatRateLimit() {
  usage.clear()
}

export function parseChatMessages(value: unknown): ChatMessage[] | string {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_CHAT_MESSAGES) {
    return `Send between 1 and ${MAX_CHAT_MESSAGES} messages.`
  }
  const messages: ChatMessage[] = []
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') return 'Check the chat messages.'
    const entry = raw as { role?: unknown; content?: unknown }
    if (entry.role !== 'user' && entry.role !== 'assistant') return 'Check the chat messages.'
    if (typeof entry.content !== 'string') return 'Check the chat messages.'
    const content = entry.content.trim()
    if (!content) return 'Type a question before you send.'
    if (content.length > (entry.role === 'user' ? MAX_CHAT_CHARS : 2000)) {
      return `Keep each question under ${MAX_CHAT_CHARS} characters.`
    }
    messages.push({ role: entry.role, content })
  }
  if (messages[messages.length - 1].role !== 'user') return 'The last chat message must be a question.'
  return messages
}

const naira = (value: number) => `₦${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`

export function buildShopContext(data: CatalogueData | null, query: string) {
  const allProducts = liveCatalogue(data)
  const stock = data?.stock ?? {}
  const matches = searchProducts(allProducts, query)
  const shopCount = sellers.filter((seller) => seller.kind === 'shop').length
  const brandCount = sellers.filter((seller) => seller.kind === 'brand').length

  const lines = [
    'SHOP FACTS',
    `Shop: Ice Paw's Hub, ${storeLocation.address}, ${storeLocation.city}, ${storeLocation.state}, ${storeLocation.country}.`,
    `Catalogue: ${allProducts.length} products from ${sellers.length} sellers (${shopCount} independent shops and ${brandCount} brand stores).`,
    `Departments: Food & feed, Treats, Toiletries, Toys, Accessories, Health & care, Habitats. Species: Dogs, Cats, Small pets, Birds, Aquatics.`,
    `Delivery: ${deliveryMethods.map((method) => `${method.label} is ${method.blurb} and costs ${naira(method.price)}`).join('; ')}.`,
    `Free shipping: standard delivery is free when the goods subtotal is ${naira(FREE_SHIPPING_AT)} or more.`,
    `Delivery area: ${states.join(', ')}.`,
    `Pickup: free. ${pickupPoints.map((point) => `${point.name}, ${point.address}, open ${point.hours}`).join('; ')}.`,
    `Payments: ${paymentMethods.map((method) => `${method.label} — ${method.blurb}`).join('; ')}.`,
    'Bank transfer: the checkout shows the account details for the order.',
    'Returns: accepted within 30 days, except unopened food and litter.',
    'Order invoice: reopen it on the order page with the order reference and the email used for the order.',
    `Boarding and grooming: ${careServices.map((service) => `${service.name} ${naira(service.price)} ${service.unit}`).join('; ')}.`,
    `Care address and hours: ${careDetails.address}. ${careDetails.hours}. ${careDetails.vaccination}. ${careDetails.reply}`,
  ]

  if (matches.length > 0) {
    lines.push('PRODUCTS THAT MATCH THE QUESTION')
    lines.push(...productLines(matches, stock))
  } else {
    lines.push('No products matched the question keywords. Do not guess product details. Ask the customer for the product name or brand.')
  }

  return lines.join('\n')
}

export function buildChatSystem(query: string, data: CatalogueData | null) {
  return `You are Paw Bot, the customer help assistant for Ice Paw's Hub, a Nigerian pet marketplace in Lagos.
If a customer asks your name, say you are Paw Bot.
Reply in simple English only. Keep answers short and friendly, usually 1 to 4 sentences or a short list. Write every price in Naira (₦).
Use only the shop facts and product matches below. Do not invent products, prices, stock, discounts, delivery times, or policies. If the answer is not in the facts, say you do not know and ask the customer to contact the shop.
Do not give medical or veterinary advice. Do not take orders or change stock. You may look up an order's status with lookup_order when the customer gives the order reference and the email used for the order. To order, tell the customer to add items to the bag on the website. For order help, staff sign in at /staff. For boarding and grooming, send an enquiry on /services.
You have two tools: list_products and lookup_order. Call list_products before you give product details or stock. Call lookup_order when a customer gives an order reference and email and asks about order status. Use only the tool result and the shop facts below.

${buildShopContext(data, query)}`
}
