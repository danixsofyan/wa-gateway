import { timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import pino from 'pino'
import { config } from './config.ts'
import {
  hashToken,
  loadSessions,
  newToken,
  parseSessionInput,
  saveSessions,
  tokenMatches,
  type SessionConfig,
} from './sessions.ts'
import { avatar, downloadMedia, parseFileInput, type Picture } from './media.ts'
import {
  connect,
  logout,
  newRuntime,
  remove,
  sendFile,
  sendText,
  type Runtime,
} from './whatsapp.ts'

const { adminToken, dataDir, port, maxBodyBytes, maxFileBytes, maxTextLength } = config
/** Base64 grows a file by a third; the rest of the JSON fits in the normal body limit. */
const maxFileBody = Math.ceil(maxFileBytes / 3) * 4 + maxBodyBytes
const SESSIONS_FILE = join(dataDir, 'sessions.json')

/** Message text and phone numbers are never logged. */
const log = pino({ level: config.logLevel })
const runtimes = new Map<string, Runtime>()

class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const bearer = (request: IncomingMessage) =>
  request.headers.authorization?.replace(/^Bearer /, '') ?? ''

function isAdmin(request: IncomingMessage) {
  const given = Buffer.from(bearer(request))
  const expected = Buffer.from(adminToken)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

async function readJson(
  request: IncomingMessage,
  limit = maxBodyBytes
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > limit) throw new HttpError(413, 'body too large')
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  try {
    const value: unknown = JSON.parse(raw || '{}')
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  } catch {
    throw new HttpError(400, 'invalid json')
  }
}

function reply(response: ServerResponse, status: number, body: object) {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  response.end(JSON.stringify(body))
}

function replyPicture(response: ServerResponse, picture: Picture | null) {
  if (!picture) throw new HttpError(404, 'not found')
  response.writeHead(200, {
    'content-type': picture.mimeType,
    'content-length': picture.body.length,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  response.end(picture.body)
}

const persist = () =>
  saveSessions(
    SESSIONS_FILE,
    [...runtimes.values()].map((rt) => rt.config)
  )

function start(config: SessionConfig) {
  const rt = newRuntime(config)
  runtimes.set(config.id, rt)
  const child = log.child({ session: config.id })
  connect(rt, dataDir, child).catch((error) => child.error({ err: error }, 'connect failed'))
}

const publicView = (rt: Runtime) => ({
  id: rt.config.id,
  name: rt.config.name,
  webhookUrl: rt.config.webhookUrl,
  status: rt.status,
  me: rt.me,
})

async function createSession(request: IncomingMessage, response: ServerResponse) {
  const input = parseSessionInput(await readJson(request))
  if (typeof input === 'string') throw new HttpError(400, `invalid ${input}`)
  if (runtimes.has(input.id)) throw new HttpError(409, 'session exists')
  const token = newToken()
  start({ ...input, tokenHash: hashToken(token), createdAt: new Date().toISOString() })
  await persist()
  reply(response, 201, { id: input.id, token })
}

async function adminRoute(request: IncomingMessage, response: ServerResponse, parts: string[]) {
  if (!isAdmin(request)) throw new HttpError(401, 'unauthorized')
  const [, , id, action] = parts
  if (!id && request.method === 'GET') {
    return reply(response, 200, { sessions: [...runtimes.values()].map(publicView) })
  }
  if (!id && request.method === 'POST') return createSession(request, response)
  const rt = id ? runtimes.get(id) : undefined
  if (!rt) throw new HttpError(404, 'not found')
  if (!action && request.method === 'DELETE') {
    await remove(rt, dataDir)
    runtimes.delete(rt.config.id)
    await persist()
    return reply(response, 200, { ok: true })
  }
  if (action === 'token' && request.method === 'POST') {
    const token = newToken()
    rt.config.tokenHash = hashToken(token)
    await persist()
    return reply(response, 200, { token })
  }
  throw new HttpError(404, 'not found')
}

async function send(rt: Runtime, request: IncomingMessage, response: ServerResponse) {
  const { to, text, typing = true } = await readJson(request)
  if (typeof to !== 'string' || !/^\d{8,15}$/.test(to)) throw new HttpError(400, 'invalid to')
  if (typeof text !== 'string' || !text.trim() || text.length > maxTextLength) {
    throw new HttpError(400, 'invalid text')
  }
  if (typeof typing !== 'boolean') throw new HttpError(400, 'invalid typing')
  if (rt.status !== 'open') throw new HttpError(503, 'not connected')
  reply(response, 200, { id: await sendText(rt, to, text, typing) })
}

async function sendFileRoute(rt: Runtime, request: IncomingMessage, response: ServerResponse) {
  const input = parseFileInput(await readJson(request, maxFileBody))
  if (typeof input === 'string') throw new HttpError(400, `invalid ${input}`)
  if (rt.status !== 'open') throw new HttpError(503, 'not connected')
  reply(response, 200, { id: await sendFile(rt, input) })
}

/** The number travels in the body, so it never lands in a proxy's access log. */
async function avatarRoute(rt: Runtime, request: IncomingMessage, response: ServerResponse) {
  const { phone } = await readJson(request)
  if (typeof phone !== 'string' || !/^\d{8,15}$/.test(phone)) {
    throw new HttpError(400, 'invalid phone')
  }
  if (rt.status !== 'open') throw new HttpError(503, 'not connected')
  replyPicture(response, await avatar(rt, phone))
}

async function sessionRoute(request: IncomingMessage, response: ServerResponse, parts: string[]) {
  const [, id, action, item] = parts
  const rt = id ? runtimes.get(id) : undefined
  if (!rt || !tokenMatches(bearer(request), rt.config.tokenHash)) {
    throw new HttpError(401, 'unauthorized')
  }
  if (action === 'status' && request.method === 'GET') {
    return reply(response, 200, { status: rt.status, qr: rt.qr, me: rt.me })
  }
  if (action === 'send' && request.method === 'POST') return send(rt, request, response)
  if (action === 'send-file' && request.method === 'POST') {
    return sendFileRoute(rt, request, response)
  }
  if (action === 'avatar' && request.method === 'POST') return avatarRoute(rt, request, response)
  if (action === 'media' && item && request.method === 'GET') {
    const child = log.child({ session: rt.config.id })
    return replyPicture(response, await downloadMedia(rt, item, child))
  }
  if (action === 'logout' && request.method === 'POST') {
    await logout(rt)
    return reply(response, 200, { ok: true })
  }
  throw new HttpError(404, 'not found')
}

async function route(request: IncomingMessage, response: ServerResponse) {
  const parts = (request.url ?? '/').split('?')[0]!.split('/').filter(Boolean)
  if (parts[0] === 'health' && parts.length === 1) return reply(response, 200, { ok: true })
  if (parts[0] === 'admin' && parts[1] === 'sessions') return adminRoute(request, response, parts)
  if (parts[0] === 's') return sessionRoute(request, response, parts)
  throw new HttpError(404, 'not found')
}

createServer((request, response) => {
  route(request, response).catch((error: Error) => {
    const status = error instanceof HttpError ? error.status : 500
    if (status === 500) log.error({ err: error.message }, 'request failed')
    if (!response.headersSent) {
      reply(response, status, { error: status === 500 ? 'internal' : error.message })
    }
  })
}).listen(port, () => log.info({ port }, 'gateway listening'))

for (const session of await loadSessions(SESSIONS_FILE)) start(session)
log.info({ sessions: runtimes.size }, 'sessions loaded')
