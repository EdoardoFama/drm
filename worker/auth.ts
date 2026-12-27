import type { MiddlewareHandler } from 'hono'
import { getCookie } from 'hono/cookie'
import { safeCompareStrings } from './security'
import type { AppEnv, Env, UsuarioRow } from './types'

const DEFAULT_SECRET = 'drm_cloudflare_super_secret_jwt_key_2026_prod_key_32_chars'
const PBKDF2_ITERATIONS = 100000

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

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i]
  }
  return diff === 0
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  )

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  )

  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(new Uint8Array(derivedBits))}`
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  try {
    const parts = storedHash.split('$')
    if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') {
      return false
    }
    const iterations = Number(parts[1])
    if (!Number.isFinite(iterations) || iterations <= 0 || iterations > 100000) {
      return false
    }
    const salt = base64ToBytes(parts[2])
    const expected = base64ToBytes(parts[3])

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    )

    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      expected.length * 8
    )

    return timingSafeEqual(new Uint8Array(derivedBits), expected)
  } catch {
    return false
  }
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

export function getJwtExpirationSeconds(env: Env, manterConectado = true): number {
  if (!manterConectado) return 86400 // 24 horas
  const parsed = Number(env.JWT_EXPIRATION_SECONDS)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 2592000 // 30 dias padrão
}

export async function generateJwtToken(
  username: string,
  env: Env,
  expiresInSeconds?: number
): Promise<string> {
  const secret = env.JWT_SECRET || DEFAULT_SECRET
  const now = Math.floor(Date.now() / 1000)
  const ttl =
    expiresInSeconds && Number.isFinite(expiresInSeconds) && expiresInSeconds > 0
      ? expiresInSeconds
      : getJwtExpirationSeconds(env, true)
  const exp = now + ttl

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

function getLegacyUsers(env: Env): Array<{ user: string; pass: string }> {
  return [
    { user: env.APP_ADMIN_USERNAME || 'delrey', pass: env.APP_ADMIN_PASSWORD || 'delrey123' },
    { user: env.APP_KAIO_USERNAME || 'kaiolucas', pass: env.APP_KAIO_PASSWORD || 'aecproblematica' },
    { user: env.APP_TIGO_USERNAME || 'tigo5x', pass: env.APP_TIGO_PASSWORD || 'tigo5x123' },
    { user: env.APP_MONZA_USERNAME || 'monza', pass: env.APP_MONZA_PASSWORD || 'monza123' },
    {
      user: env.APP_LUISPAULO_USERNAME || 'luispaulo',
      pass: env.APP_LUISPAULO_PASSWORD || 'luispaulo123',
    },
  ]
}

export function isLegacyUsername(username: string, env: Env): boolean {
  const norm = username.trim().toLowerCase()
  return getLegacyUsers(env).some((u) => u.user.toLowerCase() === norm)
}

export function getLegacyUserRecord(
  username: string,
  env: Env
): { user: string; pass: string } | undefined {
  const norm = username.trim().toLowerCase()
  return getLegacyUsers(env).find((u) => u.user.toLowerCase() === norm)
}

export type AuthResult =
  | { status: 'ok'; username: string }
  | { status: 'unverified'; email: string }
  | { status: 'invalid' }

export async function authenticateUser(
  rawLogin: string,
  password: string,
  env: Env
): Promise<AuthResult> {
  const login = rawLogin.trim()
  if (!login || !password) {
    return { status: 'invalid' }
  }

  // 1. Prioriza registro na tabela usuario (permite que contas legadas alterem senha/e-mail em Minha Conta)
  try {
    const user = await env.DB.prepare(
      `SELECT * FROM usuario WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1`
    )
      .bind(login, login)
      .first<UsuarioRow>()

    if (user) {
      const validPass = await verifyPassword(password, user.password_hash)
      if (!validPass) {
        return { status: 'invalid' }
      }
      if (!user.email_verificado) {
        return { status: 'unverified', email: user.email }
      }
      return { status: 'ok', username: user.username }
    }
  } catch (err) {
    console.error('Erro ao consultar tabela usuario no D1:', err)
  }

  // 2. Fallback para contas legadas que ainda não customizaram perfil/senha no banco
  const legacyMatch = getLegacyUsers(env).find(
    (u) => u.user.toLowerCase() === login.toLowerCase() && safeCompareStrings(u.pass, password)
  )
  if (legacyMatch) {
    return { status: 'ok', username: legacyMatch.user }
  }

  return { status: 'invalid' }
}

// Rate limiter simples por isolate (compatível com RateLimitingFilter do Java)
interface RateBucket {
  windowStart: number
  count: number
}
const authRateMap = new Map<string, RateBucket>()
const apiRateMap = new Map<string, RateBucket>()

const AUTH_RATE_PATHS = new Set([
  '/api/login',
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/verify-email',
  '/api/auth/resend-code',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
])

const MAX_RATE_BUCKETS = 500

function pruneExpiredBuckets(map: Map<string, RateBucket>, now: number): void {
  if (map.size <= MAX_RATE_BUCKETS) return
  for (const [key, bucket] of map) {
    if (now - bucket.windowStart > 60000) {
      map.delete(key)
    }
  }
}

function isRateLimited(key: string, map: Map<string, RateBucket>, maxLimit: number): boolean {
  const now = Date.now()
  pruneExpiredBuckets(map, now)
  const existing = map.get(key)
  if (!existing || now - existing.windowStart > 60000) {
    map.set(key, { windowStart: now, count: 1 })
    return false
  }
  existing.count += 1
  return existing.count > maxLimit
}

// Proteção contra força bruta nos códigos de 6 dígitos (invalida após 5 erros)
const codeAttemptsMap = new Map<string, RateBucket>()
export const MAX_CODE_ATTEMPTS = 5

export function recordFailedCodeAttempt(scopeKey: string): number {
  const now = Date.now()
  pruneExpiredBuckets(codeAttemptsMap, now)
  const existing = codeAttemptsMap.get(scopeKey)
  if (!existing || now - existing.windowStart > 15 * 60 * 1000) {
    codeAttemptsMap.set(scopeKey, { windowStart: now, count: 1 })
    return 1
  }
  existing.count += 1
  return existing.count
}

export function clearFailedCodeAttempts(scopeKey: string): void {
  codeAttemptsMap.delete(scopeKey)
}

export const rateLimitMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const path = new URL(c.req.url).pathname
  if (path.startsWith('/api/')) {
    const ip =
      c.req.header('CF-Connecting-IP') ||
      c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() ||
      'unknown'

    if (c.req.method === 'POST' && AUTH_RATE_PATHS.has(path)) {
      if (isRateLimited(ip, authRateMap, 10)) {
        return c.json(
          { error: 'Muitas tentativas. Por favor, aguarde um minuto.', status: 429 },
          429
        )
      }
    } else if (isRateLimited(ip, apiRateMap, 120)) {
      return c.json(
        { error: 'Limite de requisições excedido. Por favor, aguarde um momento.', status: 429 },
        429
      )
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
    return c.json({ error: 'Não autenticado' }, 401)
  }

  const username = await verifyJwtToken(token, c.env)
  if (!username) {
    return c.json({ error: 'Token inválido ou expirado' }, 401)
  }

  c.set('username', username)
  await next()
}
