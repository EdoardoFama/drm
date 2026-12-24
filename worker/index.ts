import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { deleteCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import {
  generateJwtToken,
  getJwtExpirationSeconds,
  jwtAuthMiddleware,
  rateLimitMiddleware,
  validateUserCredentials,
} from './auth'
import { alertasRoutes } from './routes/alertas'
import { anexosRoutes } from './routes/anexos'
import { carroRoutes } from './routes/carro'
import { combustivelRoutes } from './routes/combustivel'
import { dashboardRoutes } from './routes/dashboard'
import { exportImportRoutes } from './routes/exportImport'
import { hodometroRoutes } from './routes/hodometro'
import { pecasRoutes } from './routes/pecas'
import { problemasRoutes } from './routes/problemas'
import { projecaoRoutes } from './routes/projecao'
import { trocasRoutes } from './routes/trocas'
import type { AppContext, AppEnv } from './types'

const app = new Hono<AppEnv>()

app.use(
  '/api/*',
  cors({
    origin: (origin) => origin || '*',
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Vehicle-Id'],
    exposeHeaders: ['Set-Cookie', 'Authorization'],
    credentials: true,
  })
)

app.use('*', rateLimitMiddleware)

// ---- Healthcheck público (Zero Cold Start no Cloudflare Workers) ----
const healthHandler = async (c: AppContext) => {
  const response: Record<string, unknown> = {
    status: 'UP',
    service: 'drm',
    runtime: 'cloudflare-workers',
    timestamp: Date.now(),
  }
  try {
    const row = await c.env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>()
    response.database = row?.ok === 1 ? 'UP' : 'UNKNOWN'
  } catch (err) {
    response.database = 'DOWN'
    response.dbError = err instanceof Error ? err.message : String(err)
  }
  return c.json(response)
}

app.get('/health', healthHandler)
app.get('/api/health', healthHandler)

// ---- Autenticação pública (/api/login form-urlencoded ou JSON, /api/auth/login JSON, /api/logout) ----
async function handleLogin(c: AppContext) {
  let username = ''
  let password = ''

  const contentType = c.req.header('Content-Type') || ''
  if (contentType.includes('application/json')) {
    const body = await c.req
      .json<{ username?: string; password?: string }>()
      .catch((): { username?: string; password?: string } => ({}))
    username = body.username || ''
    password = body.password || ''
  } else {
    const body = await c.req.parseBody()
    username = typeof body['username'] === 'string' ? body['username'] : ''
    password = typeof body['password'] === 'string' ? body['password'] : ''
  }

  const validUser = validateUserCredentials(username, password, c.env)
  if (!validUser) {
    return c.json({ error: 'Credenciais inválidas' }, 401)
  }

  const token = await generateJwtToken(validUser, c.env)
  const expiresIn = getJwtExpirationSeconds(c.env)
  const isSecure = new URL(c.req.url).protocol === 'https:'

  setCookie(c, 'jwt_token', token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isSecure,
    path: '/',
    maxAge: expiresIn,
  })

  return c.json({
    status: 'ok',
    token,
    username: validUser,
    expiresIn,
  })
}

app.post('/api/login', handleLogin)
app.post('/api/auth/login', handleLogin)

app.post('/api/logout', (c) => {
  deleteCookie(c, 'jwt_token', { path: '/' })
  return c.json({ status: 'logged_out' })
})

// ---- Rotas autenticadas da API ----
app.use('/api/*', jwtAuthMiddleware)

app.get('/api/auth/me', (c) => {
  return c.json({
    authenticated: true,
    username: c.get('username'),
  })
})

app.route('/api/carro', carroRoutes)
app.route('/api/pecas', pecasRoutes)
app.route('/api/trocas', trocasRoutes)
app.route('/api/anexos', anexosRoutes)
app.route('/api/combustivel', combustivelRoutes)
app.route('/api/hodometro', hodometroRoutes)
app.route('/api/alertas', alertasRoutes)
app.route('/api/projecao', projecaoRoutes)
app.route('/api/problemas', problemasRoutes)
app.route('/api/dashboard', dashboardRoutes)
app.route('/api', exportImportRoutes)

// Tratamento global de erros
app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json({ error: err.message, status: err.status }, err.status)
  }
  console.error('Erro interno no Worker:', err)
  return c.json(
    { error: err instanceof Error ? err.message : 'Erro interno do servidor', status: 500 },
    500
  )
})

// Fallback para Static Assets (SPA React compilado em dist/client)
app.all('*', async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw)
  }
  return c.json({
    status: 'UP',
    name: 'DRM API (Cloudflare Workers)',
    docs: '/api/health',
  })
})

export default app
