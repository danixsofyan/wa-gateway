/** How far a sent message got; `failed` means WhatsApp refused it after accepting the send. */
export type ReceiptStatus = 'failed' | 'delivered' | 'read'

const ORDER: ReceiptStatus[] = ['failed', 'delivered', 'read']

/** Baileys: 0 error, 1 pending, 2 on the server, 3 delivered, 4 read, 5 played. */
export function receiptStatus(status: number | null | undefined): ReceiptStatus | null {
  if (status === 0) return 'failed'
  if (status === 3) return 'delivered'
  return status === 4 || status === 5 ? 'read' : null
}

/** Keeps the furthest status per message, because WhatsApp repeats and reorders receipts. */
export function collect(receipts: Map<string, ReceiptStatus>, id: string, status: ReceiptStatus) {
  const known = receipts.get(id)
  if (!known || ORDER.indexOf(status) > ORDER.indexOf(known)) receipts.set(id, status)
}

/** `…/webhook` becomes `…/webhook/receipts`; the query stays. */
export function receiptsUrl(webhookUrl: string) {
  const url = new URL(webhookUrl)
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/receipts`
  return url.href
}

/** Receipts per webhook call. */
export const RECEIPT_BATCH = 100
