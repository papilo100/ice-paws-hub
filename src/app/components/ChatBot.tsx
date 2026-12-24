import { MessageCircle, Send, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { cx } from '../lib/cx'

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

const GREETING = "Hello, I am Paw Bot. Ask me about Ice Paw's Hub products, prices, stock, delivery, payments, or pickup."

export function ChatBot() {
  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/chat/config', { headers: { accept: 'application/json' }, cache: 'no-store' })
      .then((response) => (response.ok ? (response.json() as Promise<{ enabled?: unknown } | null>) : null))
      .then((data) => {
        if (!cancelled) setEnabled(data?.enabled === true)
      })
      .catch(() => {
        if (!cancelled) setEnabled(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!open) return
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
    inputRef.current?.focus()
  }, [open, messages, sending])

  if (!enabled) return null

  async function submit(event: FormEvent) {
    event.preventDefault()
    const text = draft.trim()
    if (!text || sending) return
    setError('')
    const next = [...messages, { role: 'user' as const, content: text }]
    setMessages(next)
    setDraft('')
    setSending(true)
    try {
      const history = next.slice(-8)
      const outgoing = history[0]?.role === 'assistant' ? history.slice(1) : history
      const response = await fetch('/api/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ messages: outgoing }),
      })
      const data = (await response.json().catch(() => ({}))) as { reply?: unknown; error?: unknown }
      if (!response.ok || typeof data.reply !== 'string') {
        throw new Error(typeof data.error === 'string' ? data.error : 'Paw Bot could not answer right now. Try again.')
      }
      const reply: ChatMessage = { role: 'assistant', content: data.reply }
      setMessages([...next, reply].slice(-12))
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : 'Paw Bot could not answer right now. Try again.')
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open && (
        <section
          role="dialog"
          aria-label="Paw Bot chat"
          className="flex h-[min(72vh,560px)] w-[min(92vw,380px)] flex-col overflow-hidden rounded-dialog border border-line bg-bg shadow-drawer"
        >
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <p className="text-[15px] font-medium">Paw Bot</p>
              <p className="text-[12px] text-muted">Ice Paw’s Hub helper</p>
            </div>
            <button
              type="button"
              aria-label="Close chat"
              onClick={() => setOpen(false)}
              className="grid size-9 place-items-center rounded-control text-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <X className="size-4" />
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4">
            <div className="flex justify-start">
              <p className="max-w-[85%] whitespace-pre-line rounded-[14px] border border-line bg-surface px-3.5 py-2.5 text-[14px] leading-relaxed text-fg">
                {GREETING}
              </p>
            </div>
            {messages.map((message, index) => (
              <div key={index} className={cx('flex', message.role === 'user' ? 'justify-end' : 'justify-start')}>
                <p
                  className={cx(
                    'max-w-[85%] whitespace-pre-line rounded-[14px] px-3.5 py-2.5 text-[14px] leading-relaxed',
                    message.role === 'user' ? 'bg-fg text-bg' : 'border border-line bg-surface text-fg',
                  )}
                >
                  {message.content}
                </p>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <p className="rounded-[14px] border border-line bg-surface px-3.5 py-2.5 text-[14px] text-muted">Thinking…</p>
              </div>
            )}
            {error && <p className="text-[13px] leading-relaxed text-accent">{error}</p>}
          </div>

          <form onSubmit={submit} className="flex gap-2 border-t border-line p-3">
            <label className="sr-only" htmlFor="shop-chat-input">
              Ask Paw Bot about Ice Paw’s Hub
            </label>
            <input
              id="shop-chat-input"
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={500}
              disabled={sending}
              placeholder="Ask Paw Bot about products or delivery…"
              className="h-11 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3.5 text-[14px] text-fg placeholder:text-faint focus:border-fg focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={sending || !draft.trim()}
              className="grid size-11 shrink-0 place-items-center rounded-control bg-fg text-bg transition-colors hover:bg-[#33302b] disabled:pointer-events-none disabled:opacity-50"
            >
              <Send className="size-4" />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        aria-label={open ? 'Close chat' : 'Open Paw Bot chat'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-12 items-center gap-2 rounded-full bg-fg px-4 text-[14px] font-medium text-bg shadow-soft transition-colors hover:bg-[#33302b] active:scale-[0.98]"
      >
        {open ? <X className="size-4" /> : <MessageCircle className="size-4" />}
        <span>{open ? 'Close' : 'Ask Paw Bot'}</span>
      </button>
    </div>
  )
}
