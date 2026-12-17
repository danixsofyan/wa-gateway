import assert from 'node:assert/strict'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  hashToken,
  loadSessions,
  newToken,
  parseSessionInput,
  saveSessions,
  tokenMatches,
} from './sessions.ts'

const valid = {
  id: 'toko-a',
  name: 'Toko A',
  webhookUrl: 'https://toko.test/api/webhooks/whatsapp',
  webhookToken: 'x'.repeat(32),
}

test('accepts a valid session and names the first bad field', () => {
  assert.deepEqual(parseSessionInput(valid), valid)
  assert.equal(parseSessionInput({ ...valid, id: 'Toko A' }), 'id')
  assert.equal(parseSessionInput({ ...valid, id: '../etc' }), 'id')
  assert.equal(parseSessionInput({ ...valid, webhookUrl: 'http://toko.test/x' }), 'webhookUrl')
  assert.equal(parseSessionInput({ ...valid, webhookToken: 'short' }), 'webhookToken')
  assert.deepEqual(parseSessionInput({ ...valid, webhookUrl: 'http://localhost:3123/x' }), {
    ...valid,
    webhookUrl: 'http://localhost:3123/x',
  })
})

test('matches only the issued token', () => {
  const token = newToken()
  const hash = hashToken(token)
  assert.ok(tokenMatches(token, hash))
  assert.ok(!tokenMatches(`${token}x`, hash))
  assert.ok(!tokenMatches('', hash))
})

test('saves sessions privately and loads them back', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wa-gateway-'))
  try {
    const file = join(dir, 'data', 'sessions.json')
    assert.deepEqual(await loadSessions(file), [])
    const sessions = [{ ...valid, tokenHash: hashToken('t'), createdAt: '2026-12-17T00:00:00Z' }]
    await saveSessions(file, sessions)
    assert.deepEqual(await loadSessions(file), sessions)
    assert.equal((await stat(file)).mode & 0o777, 0o600)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
