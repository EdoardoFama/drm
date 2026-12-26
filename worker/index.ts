import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { jwtAuthMiddleware, rateLimitMiddleware } from './auth'
import { logEvent, resolveAllowedCorsOrigin, securityHeadersMiddleware } from './security'
import { alertasRoutes } from './routes/alertas'
import { anexosRoutes } from './routes/anexos'
import { authPublicRoutes } from './routes/auth'
import { carroRoutes } from './routes/carro'
import { combustivelRoutes } from './routes/combustivel'
import { dashboardRoutes } from './routes/dashboard'
import { exportImportRoutes } from './routes/exportImport'
import { hodometroRoutes } from './routes/hodometro'
import { pecasRoutes } from './routes/pecas'
import { problemasRoutes } from './routes/problemas'
import { projecaoRoutes } from './routes/projecao'
import { trocasRoutes } from './routes/trocas'
import type { AppContext, AppEnv, UsuarioRow } from './types'

const app = new Hono<AppEnv>()

app.use('*', securityHeadersMiddleware)

app.use(
  '/api/*',
  cors({
    origin: (origin, c) => resolveAllowedCorsOrigin(origin, c.req.url, c.env) || '',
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
    logEvent('error', 'health_db_check_failed', {
      message: err instanceof Error ? err.message : String(err),
    })
  }
  return c.json(response)
}

app.get('/health', healthHandler)
app.get('/api/health', healthHandler)

// ---- Rotas públicas de autenticação (login, cadastro, verificação e recuperação de senha) ----
app.route('/api', authPublicRoutes)

// ---- Rotas autenticadas da API ----
app.use('/api/*', jwtAuthMiddleware)

app.get('/api/auth/me', async (c) => {
  const username = c.get('username')
  const body: Record<string, unknown> = {
    authenticated: true,
    username,
  }
  try {
    const user = await c.env.DB.prepare(
      `SELECT nome, email FROM usuario WHERE LOWER(username) = LOWER(?) LIMIT 1`
    )
      .bind(username)
      .first<Pick<UsuarioRow, 'nome' | 'email'>>()
    if (user) {
      body.nome = user.nome
      body.email = user.email
    } else if (username.toLowerCase() === 'luispaulo') {
      body.nome = 'Luis Paulo'
    }
  } catch {
    if (username.toLowerCase() === 'luispaulo') {
      body.nome = 'Luis Paulo'
    }
  }
  return c.json(body)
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
  logEvent('error', 'unhandled_worker_error', {
    path: new URL(c.req.url).pathname,
    method: c.req.method,
    message: err instanceof Error ? err.message : String(err),
  })
  return c.json({ error: 'Erro interno do servidor', status: 500 }, 500)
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
