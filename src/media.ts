import {
  downloadMediaMessage,
  normalizeMessageContent,
  type AnyMessageContent,
  type WAMessage,
} from '@whiskeysockets/baileys'
import type { Logger } from 'pino'
import { config } from './config.ts'
import type { Runtime } from './whatsapp.ts'

export type FileInput = {
  to: string
  mimeType: string
  name: string
  caption: string
  data: Buffer
}
export type Picture = { body: Buffer; mimeType: string }

const AVATAR_TTL_MS = 24 * 60 * 60 * 1000
const AVATAR_TIMEOUT_MS = 8000

export function mediaOf(message: WAMessage['message']) {
  const content = normalizeMessageContent(message)
  return (
    content?.imageMessage ??
    content?.videoMessage ??
    content?.documentMessage ??
    content?.audioMessage ??
    content?.stickerMessage ??
    null
  )
}

export function textOf(message: WAMessage['message']) {
  const content = normalizeMessageContent(message)
  return (
    content?.conversation ??
    content?.extendedTextMessage?.text ??
    content?.imageMessage?.caption ??
    content?.videoMessage?.caption ??
    content?.documentMessage?.caption ??
    ''
  )
}

/** File details for the webhook; the bytes are fetched with `GET media/{id}`. */
export function describeMedia(message: WAMessage['message']) {
  const media = mediaOf(message)
  if (!media) return null
  return {
    mimeType: media.mimetype?.split(';')[0]?.trim() || 'application/octet-stream',
    fileName: 'fileName' in media ? (media.fileName ?? null) : null,
    size: Number(media.fileLength ?? 0),
  }
}

/** Keeps the newest entries only, so a busy number cannot fill the memory. */
export function remember<V>(map: Map<string, V>, key: string, value: V, max: number) {
  map.delete(key)
  map.set(key, value)
  while (map.size > max) map.delete(map.keys().next().value!)
}

/** Returns the clean file, or the name of the first invalid field. */
export function parseFileInput(body: Record<string, unknown>): FileInput | string {
  const { to, mimeType, name, caption = '', data } = body
  if (typeof to !== 'string' || !/^\d{8,15}$/.test(to)) return 'to'
  if (typeof mimeType !== 'string' || !/^[a-z]+\/[a-z0-9.+-]{1,100}$/.test(mimeType)) {
    return 'mimeType'
  }
  if (typeof name !== 'string' || !name.trim() || name.length > 200) return 'name'
  if (typeof caption !== 'string' || caption.length > config.maxTextLength) return 'caption'
  if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return 'data'
  const bytes = Buffer.from(data, 'base64')
  if (bytes.length === 0 || bytes.length > config.maxFileBytes) return 'data'
  return { to, mimeType, name: name.trim(), caption: caption.trim(), data: bytes }
}

/** Photos, videos and audio show inline in WhatsApp; anything else goes out as a document. */
export function fileContent({ mimeType, name, caption, data }: FileInput): AnyMessageContent {
  const text = caption ? { caption } : {}
  if (mimeType === 'image/jpeg' || mimeType === 'image/png') return { image: data, ...text }
  if (mimeType === 'video/mp4') return { video: data, ...text }
  if (['audio/mpeg', 'audio/mp4', 'audio/ogg'].includes(mimeType) && !caption) {
    return { audio: data, mimetype: mimeType }
  }
  return { document: data, mimetype: mimeType, fileName: name, ...text }
}

/** Downloads a recently received file; null when it is unknown or too large. */
export async function downloadMedia(rt: Runtime, id: string, log: Logger): Promise<Picture | null> {
  const message = rt.media.get(id)
  const details = describeMedia(message?.message)
  if (!message || !details || details.size > config.maxFileBytes || !rt.socket) return null
  const body = await downloadMediaMessage(
    message,
    'buffer',
    {},
    { logger: log, reuploadRequest: rt.socket.updateMediaMessage }
  )
  return { body, mimeType: details.mimeType }
}

async function fetchAvatar(rt: Runtime, phone: string): Promise<Picture | null> {
  const url = await rt.socket
    ?.profilePictureUrl(`${phone}@s.whatsapp.net`, 'preview', AVATAR_TIMEOUT_MS)
    .catch(() => undefined)
  if (!url) return null
  const response = await fetch(url, { signal: AbortSignal.timeout(AVATAR_TIMEOUT_MS) })
  const mimeType = response.headers.get('content-type') ?? ''
  if (!response.ok || !mimeType.startsWith('image/')) return null
  return { body: Buffer.from(await response.arrayBuffer()), mimeType }
}

/** Profile picture, asked from WhatsApp at most once a day per number; null when hidden or unset. */
export async function avatar(rt: Runtime, phone: string): Promise<Picture | null> {
  const known = rt.avatars.get(phone)
  if (known && Date.now() - known.at < AVATAR_TTL_MS) return known.picture
  const picture = await fetchAvatar(rt, phone).catch(() => null)
  remember(rt.avatars, phone, { at: Date.now(), picture }, config.avatarCache)
  return picture
}
