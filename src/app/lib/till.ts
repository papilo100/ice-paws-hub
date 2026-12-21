// Till stock rules kept apart from the page, so they can be tested without a
// browser. A sale takes all lines in one server call, and a refund restores all
// lines in one server call before marking the sale refunded.
export interface TillLine {
  slug: string
  quantity: number
}

export interface TillStock {
  takeStock(lines: TillLine[]): Promise<{ error?: string }>
  restoreStock(lines: TillLine[]): Promise<{ error?: string }>
}

export interface TillSaleLike {
  reference: string
  lines: TillLine[]
  refunded?: boolean
}

/** Takes stock for the sale and records it. If stock is refused, nothing changes. */
export async function completeTillSale<T extends TillSaleLike>(
  sale: T,
  deps: { takeStock: TillStock['takeStock']; recordSale(sale: T): void },
): Promise<{ error?: string }> {
  const taken = await deps.takeStock(sale.lines)
  if (taken.error) return taken
  deps.recordSale(sale)
  return {}
}

/** Restores stock for a sale, then marks it refunded. A failed restore leaves the sale as it was. */
export async function refundTillSale(
  sale: TillSaleLike,
  deps: { restoreStock: TillStock['restoreStock']; markRefunded(reference: string): void },
): Promise<{ error?: string }> {
  if (sale.refunded) return {}
  const restored = await deps.restoreStock(sale.lines)
  if (restored.error) return { error: restored.error }
  deps.markRefunded(sale.reference)
  return {}
}
