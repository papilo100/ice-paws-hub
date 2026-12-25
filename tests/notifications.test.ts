import { expect, test } from 'bun:test'
import {
  sendEmail,
  sendWhatsApp,
  notifyOrderPlaced,
  notifyEnquiryReceived,
  notifyAbandonedBag,
} from '../src/worker/notifications'

function withFetch<T>(impl: (input: any, init?: any) => Promise<Response> | Response, fn: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch
  globalThis.fetch = impl as unknown as typeof fetch
  return fn().finally(() => {
    globalThis.fetch = original
  })
}

test('sendEmail does nothing when the Resend key is missing or the recipient is empty', async () => {
  await withFetch(async () => {
    throw new Error('fetch must not be called')
  }, async () => {
    await sendEmail({}, 'sam@example.com', 'subject', '<p>hi</p>')
    await sendEmail({ RESEND_API_KEY: 'rk' }, '', 'subject', '<p>hi</p>')
  })
})

test('sendEmail posts to Resend with the bearer token and message body', async () => {
  const calls: { url: any; init: any }[] = []
  await withFetch(async (input, init) => {
    calls.push({ url: input, init })
    return new Response('{}', { status: 200 })
  }, async () => {
    await sendEmail({ RESEND_API_KEY: 'rk' }, 'sam@example.com', 'Hello', '<p>hi</p>')
  })
  expect(calls.length).toBe(1)
  expect(calls[0].url).toBe('https://api.resend.com/emails')
  expect(calls[0].init.headers.Authorization).toBe('Bearer rk')
  const body = JSON.parse(calls[0].init.body)
  expect(body.from).toBe("Ice Paw's Hub <onboarding@resend.dev>")
  expect(body.to).toEqual(['sam@example.com'])
  expect(body.subject).toBe('Hello')
  expect(body.html).toBe('<p>hi</p>')
})

test('sendEmail uses NOTIFICATIONS_FROM_EMAIL when it is set', async () => {
  const calls: { init: any }[] = []
  await withFetch(async (_input, init) => {
    calls.push({ init })
    return new Response('{}', { status: 200 })
  }, async () => {
    await sendEmail({ RESEND_API_KEY: 'rk', NOTIFICATIONS_FROM_EMAIL: 'shop@example.com' }, 'sam@example.com', 's', 'h')
  })
  const body = JSON.parse(calls[0].init.body)
  expect(body.from).toBe('shop@example.com')
})

test('sendEmail swallows fetch errors', async () => {
  await withFetch(async () => {
    throw new Error('network down')
  }, async () => {
    await sendEmail({ RESEND_API_KEY: 'rk' }, 'sam@example.com', 's', 'h')
  })
})

test('sendWhatsApp does nothing when the Sent key is missing or the recipient is empty', async () => {
  await withFetch(async () => {
    throw new Error('fetch must not be called')
  }, async () => {
    await sendWhatsApp({}, '+2348000000000', 'hi')
    await sendWhatsApp({ SENT_API_KEY: 'sk' }, '', 'hi')
  })
})

test('sendWhatsApp posts to Sent with the api key, channel and text', async () => {
  const calls: { url: any; init: any }[] = []
  await withFetch(async (input, init) => {
    calls.push({ url: input, init })
    return new Response('{}', { status: 200 })
  }, async () => {
    await sendWhatsApp({ SENT_API_KEY: 'sk', SENT_CHANNEL: 'sms' }, '+2348000000000', 'hello there')
  })
  expect(calls.length).toBe(1)
  expect(calls[0].url).toBe('https://api.sent.dm/v3/messages')
  expect(calls[0].init.headers['x-api-key']).toBe('sk')
  const body = JSON.parse(calls[0].init.body)
  expect(body.to).toEqual(['+2348000000000'])
  expect(body.channel).toEqual(['sms'])
  expect(body.text).toBe('hello there')
})

test('sendWhatsApp defaults the channel to whatsapp and accepts SENT_DM_API_KEY', async () => {
  const calls: { init: any }[] = []
  await withFetch(async (_input, init) => {
    calls.push({ init })
    return new Response('{}', { status: 200 })
  }, async () => {
    await sendWhatsApp({ SENT_DM_API_KEY: 'dmk' }, '+2348000000000', 'hi')
  })
  const body = JSON.parse(calls[0].init.body)
  expect(body.channel).toEqual(['whatsapp'])
})

test('sendWhatsApp swallows fetch errors', async () => {
  await withFetch(async () => {
    throw new Error('network down')
  }, async () => {
    await sendWhatsApp({ SENT_API_KEY: 'sk' }, '+2348000000000', 'hi')
  })
})

test('notifyOrderPlaced sends customer and staff messages when keys are present', async () => {
  const calls: { url: string; init: any }[] = []
  const order = {
    reference: 'PP-TEST',
    email: 'sam@example.com',
    items: [{ slug: 'cloud-nap-dog-bed', option: 'Large', quantity: 2, product: { name: 'Cloud Nap Dog Bed' } }],
    subtotal: 178000,
    shipping: 6950,
    total: 184950,
    fulfilment: 'delivery',
    method: 'standard',
    payment: 'transfer',
    destination: { name: 'Sam Reed' },
    tracking: 'TRK123',
  } as any

  await withFetch(async (input, init) => {
    calls.push({ url: String(input), init })
    return new Response('{}', { status: 200 })
  }, async () => {
    await notifyOrderPlaced(order, {
      RESEND_API_KEY: 'rk',
      SENT_API_KEY: 'sk',
      STAFF_ALERT_EMAIL: 'staff@example.com',
      STAFF_ALERT_PHONE: '+2348000000000',
    })
  })

  expect(calls.length).toBe(3)
  const urls = calls.map((call) => call.url)
  expect(urls.filter((url) => url === 'https://api.resend.com/emails').length).toBe(2)
  expect(urls.filter((url) => url === 'https://api.sent.dm/v3/messages').length).toBe(1)

  const customerCall = calls.find((call) => {
    const body = JSON.parse(call.init.body)
    return body.to?.[0] === 'sam@example.com'
  })!
  const customerBody = JSON.parse(customerCall.init.body)
  expect(customerBody.subject).toBe('Your order is confirmed: PP-TEST')
  expect(customerBody.html).toContain('Subtotal: ₦178,000')
  expect(customerBody.html).toContain('Shipping: ₦6,950')
  expect(customerBody.html).toContain('Total: ₦184,950')

  const staffCall = calls.find((call) => {
    const body = JSON.parse(call.init.body)
    return body.to?.[0] === 'staff@example.com'
  })!
  const staffBody = JSON.parse(staffCall.init.body)
  expect(staffBody.subject).toBe('New order PP-TEST')
  expect(staffBody.html).toContain('Total: ₦184,950')

  const whatsappCall = calls.find((call) => call.url === 'https://api.sent.dm/v3/messages')!
  const whatsappBody = JSON.parse(whatsappCall.init.body)
  expect(whatsappBody.text).toContain('Total ₦184,950')
})

test('notifyOrderPlaced sends nothing when no keys or recipients are configured', async () => {
  const calls: any[] = []
  const order = { reference: 'PP-TEST', email: 'sam@example.com', items: [], subtotal: 0, shipping: 0, total: 0, fulfilment: 'pickup', payment: 'transfer', tracking: 'TRK', destination: { name: 'Sam' } } as any
  await withFetch(async (input, init) => {
    calls.push({ input, init })
    return new Response('{}', { status: 200 })
  }, async () => {
    await notifyOrderPlaced(order, {})
  })
  expect(calls.length).toBe(0)
})

test('notifyOrderPlaced is best effort when a send fails', async () => {
  const order = { reference: 'PP-TEST', email: 'sam@example.com', items: [], subtotal: 0, shipping: 0, total: 0, fulfilment: 'pickup', payment: 'transfer', tracking: 'TRK', destination: { name: 'Sam' } } as any
  await withFetch(async () => {
    throw new Error('network down')
  }, async () => {
    await notifyOrderPlaced(order, { RESEND_API_KEY: 'rk' })
  })
})

test('notifyEnquiryReceived sends customer and staff messages when keys are present', async () => {
  const calls: { url: string; init: any }[] = []
  const enquiry = {
    reference: 'ENQ-1',
    name: 'Sam Reed',
    email: 'sam@example.com',
    phone: '+2348000000000',
    service: 'grooming',
    serviceName: 'Full groom',
    petName: 'Rex',
    petType: 'dog',
    startDate: '2026-01-01',
    endDate: '2026-01-02',
    notes: 'nervous',
    createdAt: new Date().toISOString(),
  } as any

  await withFetch(async (input, init) => {
    calls.push({ url: String(input), init })
    return new Response('{}', { status: 200 })
  }, async () => {
    await notifyEnquiryReceived(enquiry, {
      RESEND_API_KEY: 'rk',
      SENT_API_KEY: 'sk',
      STAFF_ALERT_EMAIL: 'staff@example.com',
      STAFF_ALERT_PHONE: '+2347000000000',
    })
  })

  expect(calls.length).toBe(3)
  const customerCall = calls.find((call) => {
    const body = JSON.parse(call.init.body)
    return body.to?.[0] === 'sam@example.com'
  })!
  const customerBody = JSON.parse(customerCall.init.body)
  expect(customerBody.subject).toBe('We received your enquiry: ENQ-1')
  expect(customerBody.html).toContain('Full groom')

  const staffCall = calls.find((call) => {
    const body = JSON.parse(call.init.body)
    return body.to?.[0] === 'staff@example.com'
  })!
  const staffBody = JSON.parse(staffCall.init.body)
  expect(staffBody.html).toContain('ENQ-1')
  expect(staffBody.html).toContain('Notes: nervous')

  const staffWhatsappCall = calls.find((call) => call.url === 'https://api.sent.dm/v3/messages')!
  const staffWhatsappBody = JSON.parse(staffWhatsappCall.init.body)
  expect(staffWhatsappBody.text).toContain('ENQ-1')
})

test('notifyEnquiryReceived sends nothing when no keys or recipients are configured', async () => {
  const calls: any[] = []
  const enquiry = { reference: 'ENQ-1', name: 'Sam', email: 'sam@example.com', phone: '', serviceName: 'groom', petName: 'Rex', petType: 'dog', notes: '' } as any
  await withFetch(async (input, init) => {
    calls.push({ input, init })
    return new Response('{}', { status: 200 })
  }, async () => {
    await notifyEnquiryReceived(enquiry, {})
  })
  expect(calls.length).toBe(0)
})

test('notifyAbandonedBag emails the customer and messages their phone', async () => {
  const calls: { url: string; init: any }[] = []
  const bag = {
    token: 'tok123',
    email: 'sam@example.com',
    phone: '+2348000000000',
    items: [{ slug: 'cloud-nap-dog-bed', name: 'Cloud Nap Dog Bed', quantity: 2, option: 'Large' }],
    createdAt: new Date().toISOString(),
  } as any

  await withFetch(async (input, init) => {
    calls.push({ url: String(input), init })
    return new Response('{}', { status: 200 })
  }, async () => {
    await notifyAbandonedBag(bag, 'https://example.test/?bag=tok123', {
      RESEND_API_KEY: 'rk',
      SENT_API_KEY: 'sk',
    })
  })

  expect(calls.length).toBe(2)
  const emailCall = calls.find((call) => call.url === 'https://api.resend.com/emails')!
  const emailBody = JSON.parse(emailCall.init.body)
  expect(emailBody.to).toEqual(['sam@example.com'])
  expect(emailBody.subject).toBe("You left something in your bag at Ice Paw’s Hub")
  expect(emailBody.html).toContain('Cloud Nap Dog Bed')
  expect(emailBody.html).toContain('https://example.test/?bag=tok123')

  const whatsappCall = calls.find((call) => call.url === 'https://api.sent.dm/v3/messages')!
  const whatsappBody = JSON.parse(whatsappCall.init.body)
  expect(whatsappBody.text).toContain('https://example.test/?bag=tok123')
})

test('notifyAbandonedBag sends nothing when the bag has no contact details', async () => {
  const calls: any[] = []
  const bag = { token: 'tok', email: '', phone: '', items: [], createdAt: new Date().toISOString() } as any
  await withFetch(async (input, init) => {
    calls.push({ input, init })
    return new Response('{}', { status: 200 })
  }, async () => {
    await notifyAbandonedBag(bag, 'https://example.test/?bag=tok', { RESEND_API_KEY: 'rk', SENT_API_KEY: 'sk' })
  })
  expect(calls.length).toBe(0)
})