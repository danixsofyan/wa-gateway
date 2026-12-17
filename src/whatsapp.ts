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
  type ConnectionState,
  type WAMessage,
  type WAMessageKey,
  type WASocket,
} from '@whiskeysockets/baileys'
import type { Logger } from 'pino'
import QRCode from 'qrcode'
import { config } from './config.ts'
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
}

export const newRuntime = (config: SessionConfig): Runtime => ({
  config,
  socket: null,
  status: 'connecting',
  qr: null,
  me: null,
  stopped: false,
  queue: Promise.resolve(),
})

const digitsOf = (jid: string) => jid.split('@')[0]!.split(':')[0]!

/** New chats are addressed by LID; the phone number is then in remoteJidAlt. */
function phoneOf(key: WAMessageKey) {
  const jid = [key.remoteJid, key.remoteJidAlt].find((candidate) => isPnUser(candidate ?? ''))
  return jid ? digitsOf(jid) : null
}

function textOf(message: WAMessage['message']) {
  return (
    message?.conversation ??
    message?.extendedTextMessage?.text ??
    message?.imageMessage?.caption ??
    message?.videoMessage?.caption ??
    message?.documentMessage?.caption ??
    ''
  )
}

const hasMedia = (message: WAMessage['message']) =>
  Boolean(
    message?.imageMessage ??
    message?.videoMessage ??
    message?.documentMessage ??
    message?.audioMessage ??
    message?.stickerMessage
  )

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Posts with exponential retries (1, 2, 4… s); clients store each message id once. */
async function deliver(rt: Runtime, payload: object, log: Logger) {
  for (let attempt = 0; attempt < config.webhookAttempts; attempt++) {
    try {
      const response = await fetch(rt.config.webhookUrl, {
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

async function forward(rt: Runtime, message: WAMessage, log: Logger) {
  const { key } = message
  if (key.fromMe || !key.remoteJid || isJidGroup(key.remoteJid)) return
  if (key.remoteJid === 'status@broadcast' || !key.id) return
  const sender = phoneOf(key)
  const text = textOf(message.message)
  const media = hasMedia(message.message)
  if (!sender || (!text && !media)) return
  const delivered = await deliver(
    rt,
    {
      device: rt.me,
      sender,
      name: message.pushName ?? null,
      message: text,
      id: key.id,
      timestamp: String(message.messageTimestamp ?? ''),
      media,
    },
    log
  )
  if (delivered) await rt.socket?.readMessages([key]).catch(() => undefined)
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
  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return
    for (const message of messages) void forward(rt, message, log)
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

/** Shows "typing…" for a moment, then sends; queued per number. */
export function sendText(rt: Runtime, to: string, text: string): Promise<string> {
  const run = async () => {
    const sock = rt.socket
    if (!sock || rt.status !== 'open') throw new Error('not connected')
    const jid = `${to}@s.whatsapp.net`
    await sock.sendPresenceUpdate('composing', jid).catch(() => undefined)
    await sleep(
      Math.min(config.typingMaxMs, config.typingBaseMs + text.length * config.typingPerCharMs)
    )
    const sent = await sock.sendMessage(jid, { text })
    await sock.sendPresenceUpdate('paused', jid).catch(() => undefined)
    await sleep(config.sendGapMs)
    return sent?.key.id ?? ''
  }
  const result = rt.queue.then(run, run)
  rt.queue = result.catch(() => undefined)
  return result
}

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
