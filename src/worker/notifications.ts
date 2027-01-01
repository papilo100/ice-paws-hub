// Best-effort notifications for new orders and enquiries. Email goes through
// Resend (RESEND_API_KEY) and WhatsApp/SMS through Sent (SENT_API_KEY or
// SENT_DM_API_KEY). Nothing is sent when the keys are missing, so local dev
// and tests keep working with no extra setup. A failed send never fails the
// request that triggered it.

import type { OrderStatus, OrderSummary } from '../data/orders'
import type { Enquiry } from './enquiries'
import type { AbandonedBag } from './abandoned'

type NotifyEnv = {
  RESEND_API_KEY?: string
  NOTIFICATIONS_FROM_EMAIL?: string
  STAFF_ALERT_EMAIL?: string
  STAFF_ALERT_EMAILS?: string
  SENT_API_KEY?: string
  SENT_DM_API_KEY?: string
  STAFF_ALERT_PHONE?: string
  STAFF_ALERT_PHONES?: string
  SENT_CHANNEL?: string
}

function list(value: unknown): string[] {
  if (typeof value !== 'string') return []
  return [...new Set(value.split(/[,;]/).map((part) => part.trim()).filter(Boolean))]
}

function resendKey(env: NotifyEnv | undefined): string {
  return (env?.RESEND_API_KEY ?? '').trim()
}

function sentKey(env: NotifyEnv | undefined): string {
  return ((env?.SENT_API_KEY ?? env?.SENT_DM_API_KEY) ?? '').trim()
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export async function sendEmail(env: unknown, to: string, subject: string, html: string): Promise<void> {
  const typed = env as NotifyEnv | undefined
  const key = resendKey(typed)
  if (!key || !to) return
  const from = (typed?.NOTIFICATIONS_FROM_EMAIL ?? '').trim() || "Ice Paw's Hub <onboarding@resend.dev>"
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, html }),
    })
  } catch {
    // Best effort: a failed email must not fail the order or enquiry.
  }
}

export async function sendWhatsApp(env: unknown, to: string, text: string): Promise<void> {
  const typed = env as NotifyEnv | undefined
  const key = sentKey(typed)
  if (!key || !to) return
  const channel = (typed?.SENT_CHANNEL ?? '').trim() || 'whatsapp'
  try {
    await fetch('https://api.sent.dm/v3/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: [to], channel: [channel], text }),
    })
  } catch {
    // Best effort: a failed message must not fail the order or enquiry.
  }
}

function orderItemsHtml(order: OrderSummary): string {
  return order.items
    .map((item) => `<li>${item.quantity}&times; ${escapeHtml(item.product?.name ?? item.slug)}${item.option ? ` (${escapeHtml(item.option)})` : ''}</li>`)
    .join('')
}

function money(value: number): string {
  return `₦${value.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`
}

export async function notifyOrderPlaced(order: OrderSummary, env: unknown): Promise<void> {
  const typed = env as NotifyEnv | undefined
  const tasks: Promise<void>[] = []

  const customerSubject = `Your order is confirmed: ${order.reference}`
  const customerHtml = `<p>Hi ${escapeHtml(order.destination.name)},</p>
<p>Thanks for your order at Ice Paw's Hub. We have received it and will be in touch.</p>
<ul>${orderItemsHtml(order)}</ul>
<p>Subtotal: ${money(order.subtotal)}<br/>Shipping: ${money(order.shipping)}<br/>Total: ${money(order.total)}</p>
<p>Reference: ${escapeHtml(order.reference)}<br/>Tracking: ${escapeHtml(order.tracking)}<br/>Payment: ${escapeHtml(order.payment)}</p>
<p>Collect or delivery: ${order.fulfilment === 'pickup' ? 'collection' : 'delivery'}.</p>`

  if (order.email) tasks.push(sendEmail(typed, order.email, customerSubject, customerHtml))

  const staffEmails = [...list(typed?.STAFF_ALERT_EMAIL), ...list(typed?.STAFF_ALERT_EMAILS)]
  const staffHtml = `<p>New order ${escapeHtml(order.reference)} from ${escapeHtml(order.email)}.</p>
<ul>${orderItemsHtml(order)}</ul>
<p>Total: ${money(order.total)} · ${order.fulfilment === 'pickup' ? 'collection' : 'delivery'} · payment ${escapeHtml(order.payment)}.</p>`
  for (const recipient of staffEmails) {
    tasks.push(sendEmail(typed, recipient, `New order ${order.reference}`, staffHtml))
  }

  const staffPhones = [...list(typed?.STAFF_ALERT_PHONE), ...list(typed?.STAFF_ALERT_PHONES)]
  const staffText = `New order ${order.reference} from ${order.email}. Total ${money(order.total)}, ${order.fulfilment === 'pickup' ? 'collection' : 'delivery'}, payment ${order.payment}.`
  for (const phone of staffPhones) {
    tasks.push(sendWhatsApp(typed, phone, staffText))
  }

  await Promise.allSettled(tasks)
}

export async function notifyOrderStatusChanged(order: OrderSummary, status: OrderStatus, env: unknown): Promise<void> {
  const typed = env as NotifyEnv | undefined
  const tasks: Promise<void>[] = []
  const label = status.charAt(0).toUpperCase() + status.slice(1)
  const subject = `Your order ${order.reference} is now ${status}`
  const html = `<p>Hi ${escapeHtml(order.destination.name)},</p>
<p>Your order <strong>${escapeHtml(order.reference)}</strong> is now <strong>${escapeHtml(label)}</strong>.</p>
<ul>${orderItemsHtml(order)}</ul>
<p>Reference: ${escapeHtml(order.reference)}<br/>Tracking: ${escapeHtml(order.tracking)}</p>`
  if (order.email) tasks.push(sendEmail(typed, order.email, subject, html))
  await Promise.allSettled(tasks)
}

export async function notifyEnquiryReceived(enquiry: Enquiry, env: unknown): Promise<void> {
  const typed = env as NotifyEnv | undefined
  const tasks: Promise<void>[] = []

  const customerSubject = `We received your enquiry: ${enquiry.reference}`
  const customerHtml = `<p>Hi ${escapeHtml(enquiry.name)},</p>
<p>Thanks for your enquiry about ${escapeHtml(enquiry.serviceName)} for ${escapeHtml(enquiry.petName)}. We will reply by email or phone within one working day.</p>
<p>Reference: ${escapeHtml(enquiry.reference)}</p>`
  if (enquiry.email) tasks.push(sendEmail(typed, enquiry.email, customerSubject, customerHtml))

  const staffEmails = [...list(typed?.STAFF_ALERT_EMAIL), ...list(typed?.STAFF_ALERT_EMAILS)]
  const staffHtml = `<p>New enquiry ${escapeHtml(enquiry.reference)}: ${escapeHtml(enquiry.serviceName)} for ${escapeHtml(enquiry.petName)} (${escapeHtml(enquiry.petType)}) from ${escapeHtml(enquiry.name)}.</p>
<p>Email: ${escapeHtml(enquiry.email)}${enquiry.phone ? ` · Phone: ${escapeHtml(enquiry.phone)}` : ''}</p>
${enquiry.notes ? `<p>Notes: ${escapeHtml(enquiry.notes)}</p>` : ''}`
  for (const recipient of staffEmails) {
    tasks.push(sendEmail(typed, recipient, `New enquiry ${enquiry.reference}`, staffHtml))
  }

  const staffPhones = [...list(typed?.STAFF_ALERT_PHONE), ...list(typed?.STAFF_ALERT_PHONES)]
  const staffText = `New enquiry ${enquiry.reference}: ${enquiry.serviceName} for ${enquiry.petName} (${enquiry.petType}) from ${enquiry.name}. ${enquiry.email}${enquiry.phone ? ', ' + enquiry.phone : ''}.`
  for (const phone of staffPhones) {
    tasks.push(sendWhatsApp(typed, phone, staffText))
  }

  await Promise.allSettled(tasks)
}
export async function notifyAbandonedBag(bag: AbandonedBag, restoreUrl: string, env: unknown): Promise<void> {
  const typed = env as NotifyEnv | undefined
  const tasks: Promise<void>[] = []

  const itemsHtml = bag.items
    .map((item) => `<li>${item.quantity}&times; ${escapeHtml(item.name ?? item.slug)}${item.option ? ` (${escapeHtml(item.option)})` : ''}</li>`)
    .join('')
  const customerSubject = 'You left something in your bag at Ice Paw’s Hub'
  const customerHtml = `<p>Hi,</p>
<p>You left a few things in your bag at Ice Paw's Hub. Here is what you saved:</p>
<ul>${itemsHtml}</ul>
<p>Finish your order here: <a href="${escapeHtml(restoreUrl)}">${escapeHtml(restoreUrl)}</a></p>`

  if (bag.email) tasks.push(sendEmail(typed, bag.email, customerSubject, customerHtml))

  if (bag.phone) {
    tasks.push(sendWhatsApp(typed, bag.phone, `Finish your Ice Paw's Hub order: ${restoreUrl}`))
  }

  await Promise.allSettled(tasks)
}
