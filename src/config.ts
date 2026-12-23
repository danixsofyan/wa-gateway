/** Every tunable comes from the environment; invalid values stop the gateway at start. */
function int(name: string, fallback: number, min: number, max: number) {
  const raw = process.env[name]?.trim()
  if (!raw) return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer from ${min} to ${max}`)
  }
  return value
}

function required(name: string) {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} is required`)
  return value
}

export const config = {
  adminToken: required('ADMIN_TOKEN'),
  port: int('PORT', 3000, 1, 65535),
  dataDir: process.env.DATA_DIR?.trim() || '/data',
  logLevel: process.env.LOG_LEVEL?.trim() || 'info',
  maxBodyBytes: int('MAX_BODY_BYTES', 16_384, 1024, 1_048_576),
  /** Largest file accepted by /send-file and served by /media. */
  maxFileBytes: int('MAX_FILE_BYTES', 16_777_216, 1024, 67_108_864),
  mediaCache: int('MEDIA_CACHE', 500, 0, 10_000),
  avatarCache: int('AVATAR_CACHE', 1000, 1, 10_000),
  maxTextLength: int('MAX_TEXT_LENGTH', 4096, 1, 65_536),
  webhookTimeoutMs: int('WEBHOOK_TIMEOUT_MS', 15_000, 1000, 120_000),
  webhookAttempts: int('WEBHOOK_ATTEMPTS', 5, 1, 10),
  reconnectDelayMs: int('RECONNECT_DELAY_MS', 3000, 500, 600_000),
  typingBaseMs: int('TYPING_BASE_MS', 800, 0, 60_000),
  typingPerCharMs: int('TYPING_PER_CHAR_MS', 25, 0, 1000),
  typingMaxMs: int('TYPING_MAX_MS', 4000, 0, 60_000),
  sendGapMs: int('SEND_GAP_MS', 1000, 0, 60_000),
  /** Wait before posting receipts, on top of SEND_GAP_MS. */
  receiptDelayMs: int('RECEIPT_DELAY_MS', 2000, 0, 60_000),
  qrWidth: int('QR_WIDTH', 480, 128, 2048),
}
