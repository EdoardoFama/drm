import type { MiddlewareHandler } from 'hono'
import type { AppEnv, Env } from './types'

export const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif'])
export const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
])

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024 // 5 MB
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024 // 10 MB

const EXT_TO_SAFE_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

export function safeCompareStrings(a: string, b: string): boolean {
  const enc = new TextEncoder()
  const bufA = enc.encode(a)
  const bufB = enc.encode(b)
  const maxLen = Math.max(bufA.length, bufB.length)
  let diff = bufA.length ^ bufB.length
  for (let i = 0; i < maxLen; i++) {
    diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0)
  }
  return diff === 0
}

export function resolveAllowedCorsOrigin(
  origin: string | undefined,
  requestUrl: string,
  env: Env
): string | null {
  if (!origin) return null

  try {
    const reqOrigin = new URL(requestUrl).origin
    if (origin === reqOrigin) return origin
  } catch {
    // ignore malformed URL
  }

  if (
    origin === 'http://localhost:5173' ||
    origin === 'http://localhost:3000' ||
    origin === 'http://127.0.0.1:5173'
  ) {
    return origin
  }

  const configured = (env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  for (const pattern of configured) {
    if (pattern === origin) return origin
    if (pattern.startsWith('https://*.')) {
      const suffix = pattern.slice('https://*'.length)
      if (origin.startsWith('https://') && origin.endsWith(suffix)) {
        return origin
      }
    }
  }

  return null
}

export const securityHeadersMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next()

  c.header('X-Content-Type-Options', 'nosniff')
  c.header('X-Frame-Options', 'DENY')
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin')
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')

  try {
    const url = new URL(c.req.url)
    if (url.protocol === 'https:') {
      c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    }
    if (url.pathname.startsWith('/api/') && !c.res.headers.has('Cache-Control')) {
      c.header('Cache-Control', 'no-store')
    }
  } catch {
    // ignore
  }
}

export interface ValidatedUpload {
  ext: string
  safeName: string
  contentType: string
}

export function validateUploadedFile(
  file: File,
  allowedExtensions: Set<string>,
  maxBytes: number
): { ok: true; value: ValidatedUpload } | { ok: false; error: string; status: 400 | 413 } {
  if (file.size <= 0) {
    return { ok: false, error: 'Arquivo vazio não permitido.', status: 400 }
  }
  if (file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024))
    return { ok: false, error: `Arquivo excede o limite máximo de ${mb} MB.`, status: 413 }
  }

  const rawName = (file.name || 'arquivo').replace(/[\r\n\\/"<>|:*?]/g, '_').trim()
  const baseName = rawName.slice(0, 140) || 'arquivo'
  const dotIdx = baseName.lastIndexOf('.')
  const ext = dotIdx >= 0 ? baseName.slice(dotIdx).toLowerCase() : ''

  if (!ext || !allowedExtensions.has(ext)) {
    const lista = Array.from(allowedExtensions).join(', ')
    return {
      ok: false,
      error: `Formato de arquivo não permitido. Use: ${lista}.`,
      status: 400,
    }
  }

  const contentType = EXT_TO_SAFE_MIME[ext] || 'application/octet-stream'
  return { ok: true, value: { ext, safeName: baseName, contentType } }
}

export function sanitizeDownloadFilename(name: string): string {
  const cleaned = (name || 'arquivo').replace(/[\r\n"\\]/g, '_').trim()
  return cleaned.slice(0, 140) || 'arquivo'
}

/**
 * Escapa valores CSV prevenindo CSV/Formula Injection no Excel/Google Sheets.
 */
export function csvEscapeSafe(v: string | number | null | undefined): string {
  if (v == null) return ''
  let s = String(v)
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`
  }
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

export function logEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  details?: Record<string, unknown>
): void {
  const entry = JSON.stringify({
    level,
    event,
    timestamp: new Date().toISOString(),
    ...details,
  })
  if (level === 'error') console.error(entry)
  else if (level === 'warn') console.warn(entry)
  else console.log(entry)
}
