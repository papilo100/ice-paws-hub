// Social media accounts for Ice Paw’s Hub.
//
// Put the full account URL between the quotes when the account is ready, for
// example https://www.instagram.com/icepawshub/ or
// https://wa.me/2348012345678. A link with an empty url stays hidden on the
// site. Set handle to what customers should see, for example @icepawshub.
// Accounts with an orderNote also show as an order option at checkout and on
// the About page.

export type SocialKey = 'instagram' | 'whatsapp' | 'facebook' | 'x' | 'tiktok'

export interface SocialAccount {
  key: SocialKey
  label: string
  handle: string
  url: string
  orderNote?: string
}

export const socialAccounts: SocialAccount[] = [
  { key: 'instagram', label: 'Instagram', handle: '', url: '', orderNote: 'Send a direct message on Instagram to place an order.' },
  { key: 'whatsapp', label: 'WhatsApp', handle: '+234 809 054 100', url: 'https://wa.me/234809054100', orderNote: 'Send a WhatsApp message to place an order.' },
  { key: 'facebook', label: 'Facebook', handle: '', url: '' },
  { key: 'x', label: 'X', handle: '', url: '' },
  { key: 'tiktok', label: 'TikTok', handle: '', url: '' },
]

export const activeSocialAccounts = () => socialAccounts.filter((account) => account.url.trim() !== '')

export const orderSocialAccounts = () => activeSocialAccounts().filter((account) => Boolean(account.orderNote))
