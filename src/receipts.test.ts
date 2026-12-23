import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collect, receiptStatus, receiptsUrl, type ReceiptStatus } from './receipts.ts'

test('maps the WhatsApp status and skips the steps before delivery', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, null].map(receiptStatus), [
    'failed',
    null,
    null,
    'delivered',
    'read',
    'read',
    null,
  ])
})

test('never moves a message back from read to delivered', () => {
  const receipts = new Map<string, ReceiptStatus>()
  collect(receipts, 'A', 'read')
  collect(receipts, 'A', 'delivered')
  collect(receipts, 'B', 'delivered')
  collect(receipts, 'B', 'read')
  assert.deepEqual(
    [...receipts],
    [
      ['A', 'read'],
      ['B', 'read'],
    ]
  )
})

test('derives the receipts address from the webhook address', () => {
  assert.equal(receiptsUrl('https://toko.test/hook/'), 'https://toko.test/hook/receipts')
  assert.equal(receiptsUrl('https://toko.test/hook?a=1'), 'https://toko.test/hook/receipts?a=1')
})
