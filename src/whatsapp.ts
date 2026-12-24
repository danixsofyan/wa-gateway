import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  isJidGroup,
  isPnUser,
  jidNormalizedUser,
  useMultiFileAuthState,
  type AnyMessageContent,
  type ConnectionState,
  type WAMessage,
  type WAMessageKey,
  type WASocket,
} from '@whiskeysockets/baileys'
import type { Logger } from 'pino'
import QRCode from 'qrcode'
import { config } from './config.ts'
import {
  describeMedia,
  fileContent,
  remember,
  textOf,
  type FileInput,
  type Picture,
} from './media.ts'
import {
  collect,
  RECEIPT_BATCH,
  receiptStatus,
  receiptsUrl,
  type ReceiptStatus,
} from './receipts.ts'
import type { SessionConfig } from './sessions.ts'

export type Status = 'connecting' | 'qr' | 'open' | 'logged_out'

/** A running session: its config, socket and link state. */
export type Runtime = {
  config: SessionConfig
  socket: WASocket | null
  status: Status
  qr: string | null
  me: string | null
  stopped: boolean
  /** Sends go out one at a time per number, at a human pace. */
  queue: Promise<unknown>
  /** Recently received files by message id, for `GET media/{id}`; lost on a restart. */
  media: Map<string, WAMessage>
  avatars: Map<string, { at: number; picture: Picture | null }>
  /** Delivery and read marks waiting for the next webhook call. */
  receipts: Map<string, ReceiptStatus>
}

export const newRuntime = (config: SessionConfig): Runtime => ({
  config,
  socket: null,
  status: 'connecting',
  qr: null,
  me: null,
  stopped: false,
  queue: Promise.resolve(),
  media: new Map(),
  avatars: new Map(),
  receipts: new Map(),
})

const digitsOf = (jid: string) => jid.split('@')[0]!.split(':')[0]!

/** New chats are addressed by LID; the phone number is then in remoteJidAlt. */
function phoneOf(key: WAMessageKey) {
  const jid = [key.remoteJid, key.remoteJidAlt].find((candidate) => isPnUser(candidate ?? ''))
  return jid ? digitsOf(jid) : null
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Posts with exponential retries (1, 2, 4… s); clients store each message id once. */
async function deliver(
  rt: Runtime,
  payload: object,
  log: Logger,
  url: string = rt.config.webhookUrl
) {
  for (let attempt = 0; attempt < config.webhookAttempts; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${rt.config.webhookToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(config.webhookTimeoutMs),
      })
      if (response.ok) return true
      if (response.status >= 400 && response.status < 429 && response.status !== 408) {
        log.warn({ status: response.status }, 'webhook rejected message')
        return false
      }
      log.warn({ status: response.status, attempt }, 'webhook failed, retrying')
    } catch (error) {
      log.warn({ err: (error as Error).message, attempt }, 'webhook unreachable, retrying')
    }
    await sleep(1000 * 2 ** attempt)
  }
  log.error('webhook gave up on a message')
  return false
}

/**
 * Baileys reports messages that waited while the gateway was offline as `append`, and our own
 * `/send` messages too. A reply typed on the phone arrives as `notify`.
 */
export const isForwarded = (message: WAMessage, type: string) =>
  type === 'notify' || !message.key.fromMe

async function forward(rt: Runtime, message: WAMessage, log: Logger) {
  const { key } = message
  if (!key.remoteJid || isJidGroup(key.remoteJid)) return
  if (key.remoteJid === 'status@broadcast' || !key.id) return
  const sender = phoneOf(key)
  const text = textOf(message.message)
  const media = describeMedia(message.message)
  if (!sender || (!text && !media)) return
  if (media) remember(rt.media, key.id, message, config.mediaCache)
  const delivered = await deliver(
    rt,
    {
      device: rt.me,
      sender,
      name: key.fromMe ? null : (message.pushName ?? null),
      message: text,
      id: key.id,
      timestamp: String(message.messageTimestamp ?? ''),
      media: Boolean(media),
      file: media,
      fromMe: Boolean(key.fromMe),
    },
    log
  )
  if (delivered && !key.fromMe) await rt.socket?.readMessages([key]).catch(() => undefined)
}

/**
 * Collects receipts and posts them together. The wait gives the client time to store the message id
 * from `/send` before its first receipt arrives.
 */
function queueReceipt(rt: Runtime, id: string, status: ReceiptStatus, log: Logger) {
  if (rt.receipts.size === 0) {
    setTimeout(() => {
      const receipts = [...rt.receipts].map(([id, status]) => ({ id, status }))
      rt.receipts.clear()
      const url = receiptsUrl(rt.config.webhookUrl)
      for (let i = 0; i < receipts.length; i += RECEIPT_BATCH) {
        void deliver(rt, { receipts: receipts.slice(i, i + RECEIPT_BATCH) }, log, url)
      }
    }, config.receiptDelayMs)
  }
  collect(rt.receipts, id, status)
}

const authDir = (dataDir: string, id: string) => join(dataDir, 'auth', id)

export async function connect(rt: Runtime, dataDir: string, log: Logger) {
  if (rt.stopped) return
  const { state: auth, saveCreds } = await useMultiFileAuthState(authDir(dataDir, rt.config.id))
  const { version } = await fetchLatestBaileysVersion()
  const sock = makeWASocket({
    version,
    auth,
    logger: log.child({ module: 'baileys' }, { level: 'warn' }),
    browser: Browsers.ubuntu(rt.config.name),
    markOnlineOnConnect: false,
    syncFullHistory: false,
  })
  rt.socket = sock
  sock.ev.on('creds.update', saveCreds)
  sock.ev.on('connection.update', (update) => void onConnection(rt, sock, update, dataDir, log))
  sock.ev.on('messages.update', (updates) => {
    for (const { key, update } of updates) {
      const status = receiptStatus(update.status)
      if (status && key.fromMe && key.id) queueReceipt(rt, key.id, status, log)
    }
  })
  sock.ev.on('messages.upsert', ({ messages, type }) => {
    for (const message of messages) {
      if (isForwarded(message, type)) void forward(rt, message, log)
    }
  })
}

async function onConnection(
  rt: Runtime,
  sock: WASocket,
  update: Partial<ConnectionState>,
  dataDir: string,
  log: Logger
) {
  const { connection, lastDisconnect, qr } = update
  if (qr)
    Object.assign(rt, { status: 'qr', qr: await QRCode.toDataURL(qr, { width: config.qrWidth }) })
  if (connection === 'open') {
    Object.assign(rt, { status: 'open', qr: null, me: digitsOf(jidNormalizedUser(sock.user?.id)) })
    log.info('whatsapp connected')
  }
  if (connection !== 'close' || rt.socket !== sock) return
  const error = lastDisconnect?.error as { output?: { statusCode?: number } } | undefined
  const code = error?.output?.statusCode
  if (code === DisconnectReason.loggedOut) {
    Object.assign(rt, { status: 'logged_out', qr: null, me: null })
    await rm(authDir(dataDir, rt.config.id), { recursive: true, force: true })
  } else {
    rt.status = 'connecting'
  }
  if (rt.stopped) return
  log.warn({ code }, 'whatsapp connection closed, reconnecting')
  setTimeout(
    () => void connect(rt, dataDir, log).catch((err) => log.error({ err }, 'reconnect failed')),
    config.reconnectDelayMs
  )
}

/** Runs one send at a time per number. The pause after it delays the next send, not the answer. */
function enqueue(
  rt: Runtime,
  to: string,
  content: AnyMessageContent,
  typingMs: number
): Promise<string> {
  const run = async () => {
    const sock = rt.socket
    if (!sock || rt.status !== 'open') throw new Error('not connected')
    const jid = `${to}@s.whatsapp.net`
    if (typingMs > 0) {
      await sock.sendPresenceUpdate('composing', jid).catch(() => undefined)
      await sleep(typingMs)
    }
    const sent = await sock.sendMessage(jid, content)
    if (typingMs > 0) await sock.sendPresenceUpdate('paused', jid).catch(() => undefined)
    return sent?.key.id ?? ''
  }
  const result = rt.queue.then(run, run)
  rt.queue = result.then(
    () => sleep(config.sendGapMs),
    () => undefined
  )
  return result
}

/** Shows "typing…" for a moment when asked, then sends. */
export const sendText = (rt: Runtime, to: string, text: string, typing: boolean) =>
  enqueue(
    rt,
    to,
    { text },
    typing
      ? Math.min(config.typingMaxMs, config.typingBaseMs + text.length * config.typingPerCharMs)
      : 0
  )

export const sendFile = (rt: Runtime, file: FileInput) => enqueue(rt, file.to, fileContent(file), 0)

/** Unlinks the number; the session reconnects and shows a new QR code. */
export async function logout(rt: Runtime) {
  await rt.socket?.logout().catch(() => undefined)
}

/** Stops the session for good and deletes its keys (the phone shows the device as gone). */
export async function remove(rt: Runtime, dataDir: string) {
  rt.stopped = true
  await rt.socket?.logout().catch(() => rt.socket?.end(undefined))
  await rm(authDir(dataDir, rt.config.id), { recursive: true, force: true })
}
