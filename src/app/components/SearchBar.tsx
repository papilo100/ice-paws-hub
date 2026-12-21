import { Search } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { cx } from '../lib/cx'

type Props = {
  className?: string
  /** Controlled text, for pages that filter their own lists. */
  value?: string
  onChange?: (value: string) => void
  /** Search on this page instead of opening the shop. */
  onSearch?: (query: string) => void
  placeholder?: string
}

export function SearchBar({ className, value, onChange, onSearch, placeholder = 'Search products…' }: Props) {
  const [draft, setDraft] = useState('')
  const navigate = useNavigate()
  const text = value ?? draft

  function type(next: string) {
    if (value === undefined) setDraft(next)
    onChange?.(next)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const q = text.trim()
    if (onSearch) {
      onSearch(q)
      return
    }
    navigate(q ? `/shop?search=${encodeURIComponent(q)}` : '/shop')
  }

  return (
    <form onSubmit={submit} role="search" className={cx('relative flex items-center', className)}>
      <button type="submit" aria-label="Search products" className="absolute left-2 grid size-6 place-items-center text-faint transition-colors hover:text-fg">
        <Search className="size-4" />
      </button>
      <input
        type="search"
        value={text}
        onChange={(e) => type(e.target.value)}
        placeholder={placeholder}
        aria-label="Search products"
        className="h-9 w-full rounded-[11px] border border-line-strong bg-surface pl-9 pr-3 text-[13.5px] text-fg placeholder:text-faint focus:border-fg focus:outline-none sm:w-52"
      />
    </form>
  )
}
