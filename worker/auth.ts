import type { MiddlewareHandler } from 'hono'
import { getCookie } from 'hono/cookie'
import type { AppEnv, Env } from './types'

const DEFAULT_SECRET = 'drm_cloudflare_super_secret_jwt_key_2026_prod_key_32_chars'

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

async function getCryptoKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder()
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  )
}

export function getJwtExpirationSeconds(env: Env): number {
  const parsed = Number(env.JWT_EXPIRATION_SECONDS)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 86400
}

export async function generateJwtToken(username: string, env: Env): Promise<string> {
  const secret = env.JWT_SECRET || DEFAULT_SECRET
  const now = Math.floor(Date.now() / 1000)
  const exp = now + getJwtExpirationSeconds(env)

  const enc = new TextEncoder()
  const header = base64UrlEncode(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })))
  const payload = base64UrlEncode(enc.encode(JSON.stringify({ sub: username, iat: now, exp })))
  const data = `${header}.${payload}`

  const key = await getCryptoKey(secret)
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(data))
  const sig = base64UrlEncode(new Uint8Array(sigBuf))
  return `${data}.${sig}`
}

export async function verifyJwtToken(token: string, env: Env): Promise<string | null> {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const [header, payload, sig] = parts
    const secret = env.JWT_SECRET || DEFAULT_SECRET
    const key = await getCryptoKey(secret)
    const enc = new TextEncoder()
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      base64UrlDecode(sig),
      enc.encode(`${header}.${payload}`)
    )
    if (!valid) return null

    const decoded = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload))) as {
      sub?: string
      exp?: number
    }
    if (!decoded.sub) return null
    if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) return null
    return decoded.sub
  } catch {
    return null
  }
}

export function validateUserCredentials(username: string, password: string, env: Env): string | null {
  const users: Array<{ user: string; pass: string }> = [
    { user: env.APP_ADMIN_USERNAME || 'delrey', pass: env.APP_ADMIN_PASSWORD || 'delrey123' },
    { user: env.APP_KAIO_USERNAME || 'kaiolucas', pass: env.APP_KAIO_PASSWORD || 'aecproblematica' },
    { user: env.APP_TIGO_USERNAME || 'tigo5x', pass: env.APP_TIGO_PASSWORD || 'tigo5x123' },
    { user: env.APP_MONZA_USERNAME || 'monza', pass: env.APP_MONZA_PASSWORD || 'monza123' },
  ]

  const match = users.find((u) => u.user === username && u.pass === password)
  return match ? match.user : null
}

// Rate limiter simples por isolate (compatível com RateLimitingFilter do Java)
interface RateBucket {
  windowStart: number
  count: number
}
const loginRateMap = new Map<string, RateBucket>()
const apiRateMap = new Map<string, RateBucket>()

function isRateLimited(key: string, map: Map<string, RateBucket>, maxLimit: number): boolean {
  const now = Date.now()
  const existing = map.get(key)
  if (!existing || now - existing.windowStart > 60000) {
    map.set(key, { windowStart: now, count: 1 })
    return false
  }
  existing.count += 1
  return existing.count > maxLimit
}

export const rateLimitMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const path = new URL(c.req.url).pathname
  if (path.startsWith('/api/')) {
    const ip =
      c.req.header('CF-Connecting-IP') ||
      c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() ||
      'unknown'

    const isLogin = (path === '/api/login' || path === '/api/auth/login') && c.req.method === 'POST'
    if (isLogin) {
      if (isRateLimited(ip, loginRateMap, 10)) {
        return c.json({ error: 'Muitas tentativas de login. Por favor, aguarde um minuto.', status: 429 }, 429)
      }
    } else if (isRateLimited(ip, apiRateMap, 120)) {
      return c.json({ error: 'Limite de requisições excedido. Por favor, aguarde um momento.', status: 429 }, 429)
    }
  }
  await next()
}

export const jwtAuthMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  let token: string | undefined

  const authHeader = c.req.header('Authorization')
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim()
  }
  if (!token) {
    token = getCookie(c, 'jwt_token')
  }
  if (!token) {
    token = c.req.query('token')
  }

  if (!token) {
    return c.json({ error: 'Não autenticado' }, 401)
  }

  const username = await verifyJwtToken(token, c.env)
  if (!username) {
    return c.json({ error: 'Token inválido ou expirado' }, 401)
  }

  c.set('username', username)
  await next()
}
