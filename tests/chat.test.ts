import { afterEach, expect, test } from 'bun:test'
import app from '../src/worker/index'
import { resetChatRateLimit } from '../src/worker/chat'
import { runShopTool } from '../src/worker/paw-bot'
import { createMemoryOrders } from '../src/worker/orders'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
  resetChatRateLimit()
})

function post(body: unknown, env: Record<string, unknown> = { ANTHROPIC_API_KEY: 'test-key' }, ip = 'chat-test') {
  return app.request(
    'https://example.test/api/chat',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    },
    env as any,
  )
}

async function readJson<T = any>(response: Response): Promise<T> {
  return (await response.json()) as T
}

test('chat config turns on only when the Anthropic key is set, and chat refuses without it', async () => {
  const off = await app.request('https://example.test/api/chat/config')
  expect(off.status).toBe(200)
  expect((await readJson(off)).enabled).toBe(false)

  const on = await app.request('https://example.test/api/chat/config', undefined, { ANTHROPIC_API_KEY: 'test-key' } as any)
  expect((await readJson(on)).enabled).toBe(true)

  const refused = await post({ messages: [{ role: 'user', content: 'Hello' }] }, {})
  expect(refused.status).toBe(503)
  expect((await readJson(refused)).error).toBeString()
})

test('chat messages are validated before any model call', async () => {
  let calls = 0
  globalThis.fetch = (async () => {
    calls += 1
    return Response.json({ content: [{ type: 'text', text: 'ok' }] })
  }) as unknown as typeof fetch

  const badBodies = [
    'null',
    '[]',
    '{}',
    { messages: [] },
    { messages: [{ role: 'user', content: '' }] },
    { messages: [{ role: 'assistant', content: 'Hello' }] },
    { messages: [{ role: 'system', content: 'Hello' }] },
    { messages: [{ role: 'user', content: 'x'.repeat(501) }] },
    { messages: Array.from({ length: 9 }, () => ({ role: 'user', content: 'Hello' })) },
  ]
  for (const body of badBodies) {
    const response = await post(body)
    expect(response.status).toBe(400)
    expect((await readJson(response)).error).toBeString()
  }
  expect(calls).toBe(0)
})

test('chat sends shop facts and matching products to Anthropic and returns the reply', async () => {
  const calls: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.url
    calls.push({ url, init })
    return Response.json({ content: [{ type: 'text', text: 'The Cloud nap dog bed is ₦89,000. Standard delivery is ₦6,950.' }] })
  }) as unknown as typeof fetch

  const response = await post(
    { messages: [{ role: 'user', content: 'How much is the cloud nap dog bed and delivery?' }] },
    { ANTHROPIC_API_KEY: 'test-key' },
    'chat-ok',
  )
  expect(response.status).toBe(200)
  expect((await readJson(response)).reply).toBe('The Cloud nap dog bed is ₦89,000. Standard delivery is ₦6,950.')
  expect(calls.length).toBe(1)
  expect(calls[0].url).toBe('https://api.anthropic.com/v1/messages')

  const headers = calls[0].init?.headers as Record<string, string>
  expect(headers.Authorization).toBe('Bearer test-key')
  expect(headers['anthropic-version']).toBe('2026-10-21')

  const sent = JSON.parse(String(calls[0].init?.body))
  expect(sent.model).toBe('claude-haiku-5-5')
  expect(sent.max_tokens).toBe(350)
  expect(sent.messages).toEqual([{ role: 'user', content: 'How much is the cloud nap dog bed and delivery?' }])
  expect(sent.system).toContain('Gbada')
  expect(sent.system).toContain('Standard is 3 to 5 business days')
  expect(sent.system).toContain('Cloud nap dog bed')
  expect(sent.system).toContain('₦89,000')
})

test('chat uses ANTHROPIC_MODEL when set and hides provider errors', async () => {
  let sentModel = ''
  globalThis.fetch = (async (_input: any, init?: RequestInit) => {
    sentModel = JSON.parse(String(init?.body)).model
    return Response.json({ type: 'error', error: { message: 'invalid key' } }, { status: 401 })
  }) as unknown as typeof fetch

  const response = await post(
    { messages: [{ role: 'user', content: 'What is the shop address?' }] },
    { ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_MODEL: 'claude-test' },
    'chat-error',
  )
  expect(response.status).toBe(502)
  expect(sentModel).toBe('claude-test')
  const body = await readJson(response)
  expect(body.error).toBeString()
  expect(body.error).not.toContain('invalid key')
})

test('chat limits each visitor to 20 messages in 10 minutes', async () => {
  let calls = 0
  globalThis.fetch = (async () => {
    calls += 1
    return Response.json({ content: [{ type: 'text', text: 'Hello.' }] })
  }) as unknown as typeof fetch

  for (let index = 0; index < 20; index += 1) {
    const response = await post({ messages: [{ role: 'user', content: 'Hello' }] }, { ANTHROPIC_API_KEY: 'test-key' }, 'chat-rate')
    expect(response.status).toBe(200)
  }
  const blocked = await post({ messages: [{ role: 'user', content: 'Hello again' }] }, { ANTHROPIC_API_KEY: 'test-key' }, 'chat-rate')
  expect(blocked.status).toBe(429)
  expect((await readJson(blocked)).error).toBeString()
  expect(calls).toBe(20)
})

test('Paw Bot calls list_products, sends the result back and returns the final reply', async () => {
  const sent: any[] = []
  globalThis.fetch = (async (_input: any, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body))
    sent.push(body)
    if (sent.length === 1) {
      return Response.json({ content: [{ type: 'tool_use', id: 'tool-1', name: 'list_products', input: { query: 'dog food' } }] })
    }
    return Response.json({ content: [{ type: 'text', text: 'Yes, we have dog food.' }] })
  }) as unknown as typeof fetch

  const response = await post({ messages: [{ role: 'user', content: 'Do you have dog food?' }] }, { ANTHROPIC_API_KEY: 'test-key' }, 'chat-agent')
  expect(response.status).toBe(200)
  expect((await readJson(response)).reply).toBe('Yes, we have dog food.')
  expect(sent.length).toBe(2)
  expect(sent[0].tools.map((tool: any) => tool.name)).toEqual(['list_products', 'lookup_order'])
  expect(sent[1].messages.length).toBe(3)
  expect(sent[1].messages[1].role).toBe('assistant')
  const result = sent[1].messages[2]
  expect(result.role).toBe('user')
  expect(result.content[0].type).toBe('tool_result')
  expect(result.content[0].tool_use_id).toBe('tool-1')
  expect(result.content[0].content).toContain('Product page: /product/')

  const all = await runShopTool('list_products', {}, null)
  expect(all.ok).toBe(true)
  expect(all.output.length).toBeGreaterThan(0)
  const unknown = await runShopTool('drop_tables', {}, null)
  expect(unknown.ok).toBe(false)
  expect(unknown.output).toBe('Unknown tool.')
})

test('Paw Bot calls lookup_order, sends the result back and returns the final reply', async () => {
  const orders = createMemoryOrders()
  const sent: any[] = []
  globalThis.fetch = (async (_input: any, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body))
    sent.push(body)
    if (sent.length === 1) {
      return Response.json({ content: [{ type: 'tool_use', id: 'tool-2', name: 'lookup_order', input: { reference: 'PP-ABC123', email: 'sam@example.com' } }] })
    }
    return Response.json({ content: [{ type: 'text', text: 'Your order PP-ABC123 is on its way.' }] })
  }) as unknown as typeof fetch

  const response = await post(
    { messages: [{ role: 'user', content: 'Where is my order PP-ABC123?' }] },
    { ANTHROPIC_API_KEY: 'test-key', ORDERS: orders },
    'chat-order',
  )
  expect(response.status).toBe(200)
  expect((await readJson(response)).reply).toBe('Your order PP-ABC123 is on its way.')
  expect(sent.length).toBe(2)
  expect(sent[0].tools.map((tool: any) => tool.name)).toEqual(['list_products', 'lookup_order'])
  expect(sent[1].messages.length).toBe(3)
  expect(sent[1].messages[1].role).toBe('assistant')
  const result = sent[1].messages[2]
  expect(result.role).toBe('user')
  expect(result.content[0].type).toBe('tool_result')
  expect(result.content[0].tool_use_id).toBe('tool-2')
  expect(result.content[0].content).toContain('We could not find an order')

  const lookup = async (reference: string, _email: string) => `Order ${reference}: delivery, payment card, total 89000 Naira, placed 2026-01-01.`
  const found = await runShopTool('lookup_order', { reference: 'PP-ABC123', email: 'sam@example.com' }, null, lookup)
  expect(found.ok).toBe(true)
  expect(found.output).toContain('PP-ABC123')
  const missing = await runShopTool('lookup_order', {}, null, lookup)
  expect(missing.ok).toBe(false)
  expect(missing.output).toBe('Provide an order reference and the email used for the order.')
})
