import { AtSign, Camera, MessageCircle, Music2, ThumbsUp } from 'lucide-react'

import { activeSocialAccounts, orderSocialAccounts, type SocialAccount, type SocialKey } from '../../data/social'
import { cx } from '../lib/cx'

const icons: Record<SocialKey, typeof Camera> = {
  instagram: Camera,
  whatsapp: MessageCircle,
  facebook: ThumbsUp,
  x: AtSign,
  tiktok: Music2,
}

/**
 * Links to the shop's social accounts. Accounts with an empty url stay hidden,
 * so the footer has no broken links until the accounts are ready.
 */
export function SocialLinks({ accounts, className }: { accounts?: SocialAccount[]; className?: string }) {
  const shown = (accounts ?? activeSocialAccounts()).filter((account) => account.url.trim() !== '')
  if (shown.length === 0) return null

  return (
    <ul className={cx('flex flex-wrap gap-2', className)}>
      {shown.map((account) => {
        const Icon = icons[account.key]
        const name = account.handle.trim() || account.label
        return (
          <li key={account.key}>
            <a
              href={account.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${account.label}${account.handle ? `, ${account.handle}` : ''}`}
              className="inline-flex h-9 items-center gap-2 rounded-[11px] border border-line-strong px-3 text-[13px] text-muted transition-colors hover:border-fg hover:text-fg"
            >
              <Icon className="size-3.5" aria-hidden />
              {name}
            </a>
          </li>
        )
      })}
    </ul>
  )
}

/** Shown at checkout and on the About page when a social account takes orders. */
export function SocialOrderNote({ className }: { className?: string }) {
  const accounts = orderSocialAccounts()
  if (accounts.length === 0) return null

  return (
    <section className={cx('rounded-card border border-line bg-surface p-5 sm:p-6', className)}>
      <h2 className="text-[16px] font-medium">Prefer to order on social media?</h2>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">Send us your list in a message. We will confirm the price, stock and delivery before you pay.</p>
      <SocialLinks accounts={accounts} className="mt-4" />
    </section>
  )
}
