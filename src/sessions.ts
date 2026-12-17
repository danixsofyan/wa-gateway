import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/** One linked WhatsApp number and the client app that owns it. */
export type SessionConfig = {
  id: string
  /** Shown on the phone under Linked devices. */
  name: string
  webhookUrl: string
  /** Sent as `Authorization: Bearer …` with every webhook call. */
  webhookToken: string
  /** SHA-256 of the client's API token; the token itself is shown once. */
  tokenHash: string
  createdAt: string
}

export type SessionInput = Pick<SessionConfig, 'id' | 'name' | 'webhookUrl' | 'webhookToken'>

const ID = /^[a-z0-9][a-z0-9-]{1,39}$/
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//

export const newToken = () => randomBytes(24).toString('base64url')
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export function tokenMatches(given: string, hash: string) {
  const a = Buffer.from(hashToken(given), 'hex')
  const b = Buffer.from(hash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}

function isWebhookUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || LOCAL.test(value)
  } catch {
    return false
  }
}

/** Returns the clean input, or the name of the first invalid field. */
export function parseSessionInput(body: Record<string, unknown>): SessionInput | string {
  const { id, name, webhookUrl, webhookToken } = body
  if (typeof id !== 'string' || !ID.test(id)) return 'id'
  if (typeof name !== 'string' || !name.trim() || name.length > 40) return 'name'
  if (typeof webhookUrl !== 'string' || !isWebhookUrl(webhookUrl)) return 'webhookUrl'
  if (typeof webhookToken !== 'string' || webhookToken.length < 16 || webhookToken.length > 200) {
    return 'webhookToken'
  }
  return { id, name: name.trim(), webhookUrl, webhookToken }
}

export async function loadSessions(file: string): Promise<SessionConfig[]> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as SessionConfig[]
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

/** Atomic write, readable by the gateway user only (it holds webhook tokens). */
export async function saveSessions(file: string, sessions: SessionConfig[]) {
  await mkdir(dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  await writeFile(temp, JSON.stringify(sessions, null, 2), { mode: 0o600 })
  await rename(temp, file)
}
