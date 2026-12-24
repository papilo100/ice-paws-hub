import { isCannedFood, pieceNoun, piecePrice, piecesPerPack, products, sellers, type Product } from '../data/products'
import type { CatalogueData } from './catalogue'
import type { ChatMessage } from './chat'

// Paw Bot: it asks the model, runs the tools it calls, sends the
// results back and repeats until it writes a final answer. The model
// never reads the database or stock table directly; it only sees the plain text
// that a tool returns.

const MAX_AGENT_STEPS = 5

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages'
const ANTHROPIC_VERSION = '2026-10-21'

const naira = (value: number) => `₦${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`

const stopWords = new Set([
  'a', 'about', 'an', 'and', 'any', 'are', 'at', 'available', 'be', 'buy', 'can', 'cost', 'delivery', 'do', 'does', 'for',
  'from', 'get', 'has', 'have', 'how', 'i', 'in', 'is', 'it', 'me', 'much', 'my', 'need', 'of', 'on', 'or', 'please',
  'price', 'product', 'products', 'sale', 'sell', 'show', 'stock', 'tell', 'the', 'there', 'this', 'to', 'want', 'what',
  'when', 'where', 'which', 'with', 'you', 'your',
])

function tokensOf(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((word) => word.length > 1 && !stopWords.has(word))
}

function sellerNames() {
  return new Map(sellers.map((seller) => [seller.slug, seller.name]))
}

export function searchProducts(allProducts: Product[], query: string) {
  const wanted = tokensOf(query)
  if (wanted.length === 0) return []
  const names = sellerNames()
  return allProducts
    .map((product) => {
      const seller = names.get(product.seller) ?? product.seller
      const name = product.name.toLowerCase()
      const short = product.short.toLowerCase()
      const text = `${product.name} ${product.short} ${product.description} ${product.details.join(' ')} ${product.materials} ${product.category} ${product.department} ${seller} ${(product.options?.values ?? []).join(' ')}`.toLowerCase()
      let score = 0
      for (const word of wanted) {
        if (name === word) score += 6
        else if (name.includes(word)) score += 4
        if (seller.toLowerCase().includes(word)) score += 3
        if (short.includes(word)) score += 2
        if (text.includes(word)) score += 1
      }
      return { product, seller, score }
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name))
    .slice(0, 8)
}

// Products on the live shelf: the base catalogue minus hidden items, plus
// products added by staff.
export function liveCatalogue(data: CatalogueData | null) {
  const hidden = new Set(data?.hidden ?? [])
  return [
    ...products.filter((product) => !hidden.has(product.slug)),
    ...(data?.custom ?? []).filter((product) => !hidden.has(product.slug)),
  ]
}

export function productLines(matches: { product: Product; seller: string }[], stock: Record<string, number>) {
  return matches.map(({ product, seller }) => {
    const count = stock[product.slug] ?? 0
    const price = isCannedFood(product)
      ? `${naira(piecePrice(product))} per ${pieceNoun(product)}${piecesPerPack(product) > 1 ? ` (${naira(product.price)} per pack of ${piecesPerPack(product)})` : ''}`
      : naira(product.price)
    const options = product.options ? ` Options: ${product.options.name}: ${product.options.values.join(', ')}.` : ''
    return `- ${product.name} by ${seller}: ${price}; ${count > 0 ? `${count} in stock` : 'out of stock'}; ${product.short}.${options} Product page: /product/${product.slug}`
  })
}

// The tools Paw Bot can call: list the shelf, and look up an order.
type LookupOrder = (reference: string, email: string) => Promise<string>

function shopTools(lookupOrder?: LookupOrder): any[] {
  const tools: any[] = [
    {
      name: 'list_products',
      description:
        "List the live Ice Paw's Hub product shelf with price in Naira, stock count, options and product page link. You can filter the list with search words.",
      input_schema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Optional search words, for example "dog food". Leave empty to list every product.',
          },
        },
      },
    },
  ]
  if (lookupOrder) {
    tools.push({
      name: 'lookup_order',
      description: 'Look up an order status by its reference and the email used for the order.',
      input_schema: {
        type: 'object',
        properties: {
          reference: { type: 'string', description: 'The order reference, for example PP-ABC123.' },
          email: { type: 'string', description: 'The email used for the order.' },
        },
        required: ['reference', 'email'],
      },
    })
  }
  return tools
}

// Runs one tool call from the model and returns plain text for it to read.
export async function runShopTool(
  name: string,
  input: unknown,
  data: CatalogueData | null,
  lookupOrder?: (reference: string, email: string) => Promise<string>,
): Promise<{ ok: boolean; output: string }> {
  if (name === 'list_products') {
    const raw = input && typeof input === 'object' ? (input as { query?: unknown }).query : undefined
    const query = typeof raw === 'string' ? raw.trim().slice(0, 200) : ''
    const allProducts = liveCatalogue(data)
    const stock = data?.stock ?? {}
    if (query) {
      const matches = searchProducts(allProducts, query)
      if (matches.length === 0) {
        return { ok: true, output: 'No products matched that search. Do not guess product details. Ask the customer for the product name or brand.' }
      }
      return { ok: true, output: productLines(matches, stock).join('\n') }
    }
    const names = sellerNames()
    const every = allProducts.map((product) => ({ product, seller: names.get(product.seller) ?? product.seller }))
    return { ok: true, output: productLines(every, stock).join('\n') }
  }
  if (name === 'lookup_order') {
    if (!lookupOrder) return { ok: false, output: 'Order lookup is not available.' }
    const raw = input && typeof input === 'object' ? (input as { reference?: unknown; email?: unknown }) : {}
    const reference = typeof raw.reference === 'string' ? raw.reference.trim() : ''
    const email = typeof raw.email === 'string' ? raw.email.trim() : ''
    if (!reference || !email) return { ok: false, output: 'Provide an order reference and the email used for the order.' }
    try {
      return { ok: true, output: await lookupOrder(reference, email) }
    } catch {
      return { ok: false, output: 'Could not look up the order right now.' }
    }
  }
  return { ok: false, output: 'Unknown tool.' }
}

interface ContentBlock {
  type?: string
  text?: string
  id?: string
  name?: string
  input?: unknown
}

async function callClaude(apiKey: string, model: string, system: string, messages: unknown[], tools: unknown[]) {
  const response = await fetch(ANTHROPIC_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
      'anthropic-version': ANTHROPIC_VERSION,
    },
    body: JSON.stringify({ model, max_tokens: 350, system, messages, tools }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) throw new Error(`Anthropic returned ${response.status}.`)
  const data = (await response.json()) as { content?: ContentBlock[] }
  return Array.isArray(data.content) ? data.content : []
}

const textOf = (blocks: ContentBlock[]) =>
  blocks
    .filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text ?? '')
    .join('\n')
    .trim()

// Paw Bot's loop: ask the model, run any tools it calls, send the results back,
// and repeat until it writes a final answer. The loop has a step limit.
export async function askPawBot(
  apiKey: string,
  model: string,
  system: string,
  messages: ChatMessage[],
  data: CatalogueData | null = null,
  lookupOrder?: (reference: string, email: string) => Promise<string>,
) {
  const tools = shopTools(lookupOrder)
  const conversation: unknown[] = messages.map((message) => ({ role: message.role, content: message.content }))
  for (let step = 0; step < MAX_AGENT_STEPS; step += 1) {
    const blocks = await callClaude(apiKey, model, system, conversation, tools)
    const toolCalls = blocks.filter((block) => block?.type === 'tool_use')
    if (toolCalls.length === 0) {
      const reply = textOf(blocks)
      if (!reply) throw new Error('Anthropic returned no text.')
      return reply
    }
    conversation.push({ role: 'assistant', content: blocks })
    const results = await Promise.all(
      toolCalls.map(async (call) => {
        const run = await runShopTool(typeof call.name === 'string' ? call.name : '', call.input, data, lookupOrder)
        return {
          type: 'tool_result',
          tool_use_id: call.id ?? '',
          content: run.output,
          ...(run.ok ? {} : { is_error: true }),
        }
      }),
    )
    conversation.push({ role: 'user', content: results })
  }
  throw new Error('The helper used too many steps.')
}
