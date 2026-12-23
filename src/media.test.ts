import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { WAMessage } from '@whiskeysockets/baileys'

process.env.ADMIN_TOKEN ??= 'test'
const { describeMedia, fileContent, parseFileInput, remember, textOf } = await import('./media.ts')
const { isForwarded } = await import('./whatsapp.ts')

const file = {
  to: '6281234567890',
  mimeType: 'application/pdf',
  name: 'nota.pdf',
  data: Buffer.from('pdf').toString('base64'),
}

test('accepts a file and names the first bad field', () => {
  const parsed = parseFileInput(file)
  assert.ok(typeof parsed === 'object')
  assert.equal(parsed.data.toString(), 'pdf')
  assert.equal(parseFileInput({ ...file, to: '+62' }), 'to')
  assert.equal(parseFileInput({ ...file, mimeType: 'pdf' }), 'mimeType')
  assert.equal(parseFileInput({ ...file, name: ' ' }), 'name')
  assert.equal(parseFileInput({ ...file, data: 'not base64!' }), 'data')
  assert.equal(parseFileInput({ ...file, data: '' }), 'data')
})

test('sends photos inline and unknown types as a document', () => {
  const input = { to: '1', name: 'a', caption: 'hai', data: Buffer.from('x') }
  assert.ok('image' in fileContent({ ...input, mimeType: 'image/jpeg' }))
  assert.ok('video' in fileContent({ ...input, mimeType: 'video/mp4' }))
  assert.ok('document' in fileContent({ ...input, mimeType: 'image/webp' }))
  assert.ok('document' in fileContent({ ...input, mimeType: 'audio/mpeg' }))
  assert.ok('audio' in fileContent({ ...input, caption: '', mimeType: 'audio/mpeg' }))
})

test('reads a document with a caption inside its wrapper', () => {
  const message = {
    documentWithCaptionMessage: {
      message: {
        documentMessage: {
          mimetype: 'application/pdf; x=1',
          fileName: 'nota.pdf',
          fileLength: 7,
          caption: 'Ini notanya',
        },
      },
    },
  } as WAMessage['message']
  assert.equal(textOf(message), 'Ini notanya')
  assert.deepEqual(describeMedia(message), {
    mimeType: 'application/pdf',
    fileName: 'nota.pdf',
    size: 7,
  })
})

test('forwards phone replies and offline messages, never our own sends', () => {
  const message = (fromMe: boolean) => ({ key: { fromMe } }) as WAMessage
  assert.ok(isForwarded(message(false), 'notify'))
  assert.ok(isForwarded(message(false), 'append'))
  assert.ok(isForwarded(message(true), 'notify'))
  assert.ok(!isForwarded(message(true), 'append'))
})

test('forgets the oldest entry first', () => {
  const map = new Map<string, number>()
  for (const key of ['a', 'b', 'c']) remember(map, key, 1, 2)
  assert.deepEqual([...map.keys()], ['b', 'c'])
})
