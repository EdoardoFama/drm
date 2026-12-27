import { Hono } from 'hono'
import { deleteCookie, setCookie } from 'hono/cookie'
import {
  authenticateUser,
  clearFailedCodeAttempts,
  generateJwtToken,
  getJwtExpirationSeconds,
  getLegacyUserRecord,
  hashPassword,
  isLegacyUsername,
  MAX_CODE_ATTEMPTS,
  recordFailedCodeAttempt,
  verifyPassword,
} from '../auth'
import { processDailyAlertEmails } from '../cronAlerts'
import {
  enviarCodigoRecuperacaoSenha,
  enviarCodigoVerificacao,
  isMailConfigured,
  MailNotConfiguredError,
} from '../email'
import { logEvent, safeCompareStrings } from '../security'
import type { AppContext, AppEnv, UsuarioRow } from '../types'

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,40}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const CODE_EXPIRY_MS = 15 * 60 * 1000
const RESEND_COOLDOWN_SECONDS = 60

function gerarCodigo6Digitos(): string {
  const arr = new Uint32Array(1)
  crypto.getRandomValues(arr)
  return String((arr[0] % 900000) + 100000)
}

async function issueAuthSession(c: AppContext, username: string, manterConectado = true) {
  const expiresIn = getJwtExpirationSeconds(c.env, manterConectado)
  const token = await generateJwtToken(username, c.env, expiresIn)
  const isSecure = new URL(c.req.url).protocol === 'https:'

  setCookie(c, 'jwt_token', token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isSecure,
    path: '/',
    maxAge: expiresIn,
  })

  return { token, expiresIn }
}

export const authPublicRoutes = new Hono<AppEnv>()

async function handleLogin(c: AppContext) {
  let username = ''
  let password = ''
  let manterConectado = true

  const contentType = c.req.header('Content-Type') || ''
  if (contentType.includes('application/json')) {
    const body = await c.req
      .json<{ username?: string; password?: string; manterConectado?: boolean }>()
      .catch((): { username?: string; password?: string; manterConectado?: boolean } => ({}))
    username = body.username || ''
    password = body.password || ''
    if (body.manterConectado === false) manterConectado = false
  } else {
    const body = await c.req.parseBody()
    username = typeof body['username'] === 'string' ? body['username'] : ''
    password = typeof body['password'] === 'string' ? body['password'] : ''
    if (body['manterConectado'] === 'false' || body['manterConectado'] === '0') {
      manterConectado = false
    }
  }

  const result = await authenticateUser(username, password, c.env)

  if (result.status === 'unverified') {
    return c.json(
      {
        error: 'E-mail ainda não verificado. Confirme o código enviado para seu e-mail.',
        needsVerification: true,
        email: result.email,
      },
      403
    )
  }

  if (result.status !== 'ok') {
    return c.json({ error: 'Usuário ou senha incorretos' }, 401)
  }

  const { token, expiresIn } = await issueAuthSession(c, result.username, manterConectado)
  return c.json({
    status: 'ok',
    token,
    username: result.username,
    expiresIn,
  })
}

authPublicRoutes.post('/login', handleLogin)
authPublicRoutes.post('/auth/login', handleLogin)

authPublicRoutes.post('/logout', (c) => {
  deleteCookie(c, 'jwt_token', { path: '/' })
  return c.json({ status: 'logged_out' })
})

authPublicRoutes.post('/auth/register', async (c) => {
  const req = await c.req
    .json<{ nome?: string; username?: string; email?: string; password?: string }>()
    .catch((): { nome?: string; username?: string; email?: string; password?: string } => ({}))

  const nome = (req.nome || '').trim()
  const username = (req.username || '').trim().toLowerCase()
  const email = (req.email || '').trim().toLowerCase()
  const password = req.password || ''

  if (nome.length < 2) {
    return c.json({ error: 'Informe seu nome completo (mínimo 2 caracteres).' }, 400)
  }
  if (!USERNAME_PATTERN.test(username)) {
    return c.json(
      {
        error:
          'Usuário deve ter entre 3 e 40 caracteres (letras, números, ponto, traço ou underline).',
      },
      400
    )
  }
  if (!EMAIL_PATTERN.test(email)) {
    return c.json({ error: 'Informe um e-mail válido.' }, 400)
  }
  if (password.length < 6) {
    return c.json({ error: 'A senha deve ter pelo menos 6 caracteres.' }, 400)
  }
  if (isLegacyUsername(username, c.env)) {
    return c.json({ error: 'Este nome de usuário já está em uso.' }, 409)
  }

  const existentePorEmail = await c.env.DB.prepare(
    `SELECT * FROM usuario WHERE LOWER(email) = LOWER(?) LIMIT 1`
  )
    .bind(email)
    .first<UsuarioRow>()

  const existentePorUser = await c.env.DB.prepare(
    `SELECT * FROM usuario WHERE LOWER(username) = LOWER(?) LIMIT 1`
  )
    .bind(username)
    .first<UsuarioRow>()

  if (existentePorEmail && existentePorEmail.email_verificado) {
    return c.json({ error: 'Já existe uma conta verificada cadastrada com este e-mail.' }, 409)
  }
  if (existentePorUser) {
    if (
      existentePorUser.email_verificado ||
      existentePorUser.email.toLowerCase() !== email.toLowerCase()
    ) {
      return c.json({ error: 'Este nome de usuário já está em uso.' }, 409)
    }
  }

  const passwordHash = await hashPassword(password)
  const codigo = gerarCodigo6Digitos()
  const agora = new Date()
  const agoraISO = agora.toISOString()
  const expiraISO = new Date(agora.getTime() + CODE_EXPIRY_MS).toISOString()

  if (existentePorEmail) {
    await c.env.DB.prepare(
      `UPDATE usuario
       SET nome = ?, username = ?, password_hash = ?, email_verificado = 0,
           codigo_verificacao = ?, codigo_verificacao_expira_em = ?, codigo_enviado_em = ?
       WHERE id = ?`
    )
      .bind(nome, username, passwordHash, codigo, expiraISO, agoraISO, existentePorEmail.id)
      .run()
  } else {
    await c.env.DB.prepare(
      `INSERT INTO usuario
         (nome, username, email, password_hash, email_verificado, codigo_verificacao, codigo_verificacao_expira_em, codigo_enviado_em)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
    )
      .bind(nome, username, email, passwordHash, codigo, expiraISO, agoraISO)
      .run()
  }

  try {
    await enviarCodigoVerificacao(c.env, email, nome, codigo)
  } catch (err) {
    if (err instanceof MailNotConfiguredError) {
      return c.json({ error: err.message }, 503)
    }
    logEvent('error', 'smtp_send_verification_failed', {
      email,
      message: err instanceof Error ? err.message : String(err),
    })
    return c.json(
      {
        error:
          'Conta criada, mas houve falha ao enviar o e-mail pelo Gmail. Tente reenviar o código.',
      },
      500
    )
  }

  return c.json(
    {
      status: 'pending_verification',
      email,
      username,
      message: `Enviamos um código de 6 dígitos para ${email}.`,
    },
    201
  )
})

authPublicRoutes.post('/auth/verify-email', async (c) => {
  const req = await c.req
    .json<{ email?: string; codigo?: string }>()
    .catch((): { email?: string; codigo?: string } => ({}))

  const email = (req.email || '').trim().toLowerCase()
  const codigo = (req.codigo || '').trim()

  if (!email || !codigo) {
    return c.json({ error: 'Informe o e-mail e o código de 6 dígitos.' }, 400)
  }

  const usuario = await c.env.DB.prepare(
    `SELECT * FROM usuario WHERE LOWER(email) = LOWER(?) LIMIT 1`
  )
    .bind(email)
    .first<UsuarioRow>()

  if (!usuario) {
    return c.json({ error: 'Cadastro não encontrado para este e-mail.' }, 400)
  }

  if (usuario.email_verificado) {
    const { token, expiresIn } = await issueAuthSession(c, usuario.username)
    return c.json({
      status: 'verified',
      token,
      username: usuario.username,
      email: usuario.email,
      expiresIn,
    })
  }

  const expMs = usuario.codigo_verificacao_expira_em
    ? Date.parse(usuario.codigo_verificacao_expira_em)
    : 0
  if (!expMs || Date.now() > expMs) {
    return c.json(
      { error: "Este código expirou. Clique em 'Reenviar código' para receber um novo." },
      400
    )
  }

  const verifyAttemptKey = `verify:${usuario.email.toLowerCase()}`
  if (!usuario.codigo_verificacao || !safeCompareStrings(usuario.codigo_verificacao, codigo)) {
    const attempts = recordFailedCodeAttempt(verifyAttemptKey)
    if (attempts >= MAX_CODE_ATTEMPTS) {
      await c.env.DB.prepare(
        `UPDATE usuario
         SET codigo_verificacao = NULL, codigo_verificacao_expira_em = NULL
         WHERE id = ?`
      )
        .bind(usuario.id)
        .run()
      clearFailedCodeAttempts(verifyAttemptKey)
      return c.json(
        { error: "Muitas tentativas incorretas. Clique em 'Reenviar código' para gerar um novo." },
        429
      )
    }
    return c.json({ error: 'Código inválido. Confira o número enviado para seu e-mail.' }, 400)
  }

  clearFailedCodeAttempts(verifyAttemptKey)

  await c.env.DB.prepare(
    `UPDATE usuario
     SET email_verificado = 1, codigo_verificacao = NULL, codigo_verificacao_expira_em = NULL
     WHERE id = ?`
  )
    .bind(usuario.id)
    .run()

  const { token, expiresIn } = await issueAuthSession(c, usuario.username)
  return c.json({
    status: 'verified',
    token,
    username: usuario.username,
    email: usuario.email,
    expiresIn,
  })
})

authPublicRoutes.post('/auth/resend-code', async (c) => {
  const req = await c.req.json<{ email?: string }>().catch((): { email?: string } => ({}))
  const email = (req.email || '').trim().toLowerCase()

  if (!email) {
    return c.json({ error: 'Informe o e-mail.' }, 400)
  }

  const usuario = await c.env.DB.prepare(
    `SELECT * FROM usuario WHERE LOWER(email) = LOWER(?) LIMIT 1`
  )
    .bind(email)
    .first<UsuarioRow>()

  if (!usuario) {
    return c.json({ error: 'Nenhum cadastro pendente encontrado para este e-mail.' }, 400)
  }
  if (usuario.email_verificado) {
    return c.json({ error: 'Este e-mail já foi verificado. Você já pode fazer login.' }, 400)
  }

  const agora = Date.now()
  if (usuario.codigo_enviado_em) {
    const sentMs = Date.parse(usuario.codigo_enviado_em)
    if (Number.isFinite(sentMs)) {
      const elapsedSec = Math.floor((agora - sentMs) / 1000)
      if (elapsedSec < RESEND_COOLDOWN_SECONDS) {
        const restante = RESEND_COOLDOWN_SECONDS - elapsedSec
        return c.json({ error: `Aguarde ${restante}s para reenviar outro código.` }, 429)
      }
    }
  }

  const codigo = gerarCodigo6Digitos()
  const agoraISO = new Date(agora).toISOString()
  const expiraISO = new Date(agora + CODE_EXPIRY_MS).toISOString()

  await c.env.DB.prepare(
    `UPDATE usuario
     SET codigo_verificacao = ?, codigo_verificacao_expira_em = ?, codigo_enviado_em = ?
     WHERE id = ?`
  )
    .bind(codigo, expiraISO, agoraISO, usuario.id)
    .run()

  try {
    await enviarCodigoVerificacao(c.env, usuario.email, usuario.nome, codigo)
  } catch (err) {
    if (err instanceof MailNotConfiguredError) {
      return c.json({ error: err.message }, 503)
    }
    logEvent('error', 'smtp_resend_verification_failed', {
      email: usuario.email,
      message: err instanceof Error ? err.message : String(err),
    })
    return c.json({ error: 'Falha ao enviar o e-mail pelo Gmail. Tente novamente.' }, 500)
  }

  return c.json({
    status: 'sent',
    message: `Novo código enviado para ${usuario.email}.`,
  })
})

authPublicRoutes.post('/auth/forgot-password', async (c) => {
  const req = await c.req.json<{ email?: string }>().catch((): { email?: string } => ({}))
  const email = (req.email || '').trim().toLowerCase()

  if (!EMAIL_PATTERN.test(email)) {
    return c.json({ error: 'Informe um e-mail válido.' }, 400)
  }

  const usuario = await c.env.DB.prepare(
    `SELECT * FROM usuario WHERE LOWER(email) = LOWER(?) LIMIT 1`
  )
    .bind(email)
    .first<UsuarioRow>()

  if (usuario && usuario.email_verificado) {
    const codigo = gerarCodigo6Digitos()
    const expiraISO = new Date(Date.now() + CODE_EXPIRY_MS).toISOString()

    await c.env.DB.prepare(
      `UPDATE usuario
       SET token_reset_senha = ?, token_reset_expira_em = ?
       WHERE id = ?`
    )
      .bind(codigo, expiraISO, usuario.id)
      .run()

    try {
      await enviarCodigoRecuperacaoSenha(c.env, usuario.email, usuario.nome, codigo)
    } catch (err) {
      if (err instanceof MailNotConfiguredError) {
        return c.json({ error: err.message }, 503)
      }
      logEvent('error', 'smtp_reset_password_failed', {
        email: usuario.email,
        message: err instanceof Error ? err.message : String(err),
      })
      return c.json({ error: 'Erro ao enviar e-mail de recuperação.' }, 500)
    }
  }

  return c.json({
    status: 'sent',
    message:
      'Se o e-mail estiver cadastrado, enviaremos um código de 6 dígitos para redefinir sua senha.',
  })
})

authPublicRoutes.post('/auth/reset-password', async (c) => {
  const req = await c.req
    .json<{ email?: string; codigo?: string; novaSenha?: string }>()
    .catch((): { email?: string; codigo?: string; novaSenha?: string } => ({}))

  const email = (req.email || '').trim().toLowerCase()
  const codigo = (req.codigo || '').trim()
  const novaSenha = req.novaSenha || ''

  if (!email || !codigo) {
    return c.json({ error: 'Informe o e-mail e o código recebido.' }, 400)
  }
  if (novaSenha.length < 6) {
    return c.json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' }, 400)
  }

  const usuario = await c.env.DB.prepare(
    `SELECT * FROM usuario WHERE LOWER(email) = LOWER(?) LIMIT 1`
  )
    .bind(email)
    .first<UsuarioRow>()

  if (!usuario) {
    return c.json({ error: 'Código inválido ou expirado.' }, 400)
  }

  const expMs = usuario.token_reset_expira_em ? Date.parse(usuario.token_reset_expira_em) : 0
  if (!expMs || Date.now() > expMs) {
    return c.json({ error: 'Este código expirou. Solicite um novo código.' }, 400)
  }

  const resetAttemptKey = `reset:${usuario.email.toLowerCase()}`
  if (!usuario.token_reset_senha || !safeCompareStrings(usuario.token_reset_senha, codigo)) {
    const attempts = recordFailedCodeAttempt(resetAttemptKey)
    if (attempts >= MAX_CODE_ATTEMPTS) {
      await c.env.DB.prepare(
        `UPDATE usuario
         SET token_reset_senha = NULL, token_reset_expira_em = NULL
         WHERE id = ?`
      )
        .bind(usuario.id)
        .run()
      clearFailedCodeAttempts(resetAttemptKey)
      return c.json(
        { error: 'Muitas tentativas incorretas. Solicite um novo código de recuperação.' },
        429
      )
    }
    return c.json({ error: 'Código inválido.' }, 400)
  }

  clearFailedCodeAttempts(resetAttemptKey)

  const passwordHash = await hashPassword(novaSenha)
  await c.env.DB.prepare(
    `UPDATE usuario
     SET password_hash = ?, token_reset_senha = NULL, token_reset_expira_em = NULL
     WHERE id = ?`
  )
    .bind(passwordHash, usuario.id)
    .run()

  return c.json({
    status: 'ok',
    message: 'Senha atualizada com sucesso! Agora você já pode entrar.',
  })
})

export const authProtectedRoutes = new Hono<AppEnv>()

authProtectedRoutes.get('/me', async (c) => {
  const username = c.get('username')
  const body: Record<string, unknown> = {
    authenticated: true,
    username,
    nome: username.toLowerCase() === 'luispaulo' ? 'Luis Paulo' : username,
    email: '',
    receberAlertasEmail: true,
    mailConfigured: isMailConfigured(c.env),
  }

  try {
    const user = await c.env.DB.prepare(
      `SELECT nome, email, COALESCE(receber_alertas_email, 1) AS receber_alertas_email
       FROM usuario WHERE LOWER(username) = LOWER(?) LIMIT 1`
    )
      .bind(username)
      .first<{ nome: string; email: string; receber_alertas_email: number }>()
    if (user) {
      body.nome = user.nome
      body.email = user.email
      body.receberAlertasEmail = Boolean(user.receber_alertas_email)
    }
  } catch {
    // fallback caso coluna ainda não exista localmente
    const user = await c.env.DB.prepare(
      `SELECT nome, email FROM usuario WHERE LOWER(username) = LOWER(?) LIMIT 1`
    )
      .bind(username)
      .first<{ nome: string; email: string }>()
      .catch(() => null)
    if (user) {
      body.nome = user.nome
      body.email = user.email
    }
  }

  return c.json(body)
})

authProtectedRoutes.put('/profile', async (c) => {
  const username = c.get('username')
  const req = await c.req
    .json<{ nome?: string; email?: string; receberAlertasEmail?: boolean }>()
    .catch((): { nome?: string; email?: string; receberAlertasEmail?: boolean } => ({}))

  const nome = (req.nome || '').trim()
  const email = (req.email || '').trim().toLowerCase()
  const receber = req.receberAlertasEmail === false ? 0 : 1

  if (nome.length < 2) {
    return c.json({ error: 'Informe seu nome (mínimo 2 caracteres).' }, 400)
  }
  if (email && !EMAIL_PATTERN.test(email)) {
    return c.json({ error: 'Informe um e-mail válido.' }, 400)
  }

  if (email) {
    const dupEmail = await c.env.DB.prepare(
      `SELECT id, username FROM usuario WHERE LOWER(email) = LOWER(?) AND LOWER(username) <> LOWER(?) LIMIT 1`
    )
      .bind(email, username)
      .first<{ id: number; username: string }>()
    if (dupEmail) {
      return c.json({ error: 'Este e-mail já está vinculado a outra conta.' }, 409)
    }
  }

  const existente = await c.env.DB.prepare(
    `SELECT * FROM usuario WHERE LOWER(username) = LOWER(?) LIMIT 1`
  )
    .bind(username)
    .first<UsuarioRow>()

  if (existente) {
    const novoEmail = email || existente.email
    await c.env.DB.prepare(
      `UPDATE usuario SET nome = ?, email = ?, receber_alertas_email = ? WHERE id = ?`
    )
      .bind(nome, novoEmail, receber, existente.id)
      .run()
  } else {
    if (!email) {
      return c.json({ error: 'Informe um e-mail para salvar seu perfil.' }, 400)
    }
    const legacy = getLegacyUserRecord(username, c.env)
    if (!legacy) {
      return c.json({ error: 'Conta não encontrada.' }, 404)
    }
    const passHash = await hashPassword(legacy.pass)
    await c.env.DB.prepare(
      `INSERT INTO usuario (nome, username, email, password_hash, email_verificado, receber_alertas_email)
       VALUES (?, ?, ?, ?, 1, ?)`
    )
      .bind(nome, legacy.user, email, passHash, receber)
      .run()
  }

  return c.json({
    status: 'ok',
    message: 'Perfil atualizado com sucesso!',
    nome,
    email,
    receberAlertasEmail: Boolean(receber),
  })
})

authProtectedRoutes.put('/password', async (c) => {
  const username = c.get('username')
  const req = await c.req
    .json<{ senhaAtual?: string; novaSenha?: string }>()
    .catch((): { senhaAtual?: string; novaSenha?: string } => ({}))

  const senhaAtual = req.senhaAtual || ''
  const novaSenha = req.novaSenha || ''

  if (!senhaAtual) {
    return c.json({ error: 'Informe sua senha atual.' }, 400)
  }
  if (novaSenha.length < 6) {
    return c.json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' }, 400)
  }

  const existente = await c.env.DB.prepare(
    `SELECT * FROM usuario WHERE LOWER(username) = LOWER(?) LIMIT 1`
  )
    .bind(username)
    .first<UsuarioRow>()

  if (existente) {
    const ok = await verifyPassword(senhaAtual, existente.password_hash)
    if (!ok) {
      return c.json({ error: 'A senha atual está incorreta.' }, 400)
    }
    const novoHash = await hashPassword(novaSenha)
    await c.env.DB.prepare(`UPDATE usuario SET password_hash = ? WHERE id = ?`)
      .bind(novoHash, existente.id)
      .run()
  } else {
    const legacy = getLegacyUserRecord(username, c.env)
    if (!legacy || !safeCompareStrings(legacy.pass, senhaAtual)) {
      return c.json({ error: 'A senha atual está incorreta.' }, 400)
    }
    const novoHash = await hashPassword(novaSenha)
    const placeholderEmail = `${legacy.user.toLowerCase()}@perfil.drm.local`
    await c.env.DB.prepare(
      `INSERT INTO usuario (nome, username, email, password_hash, email_verificado, receber_alertas_email)
       VALUES (?, ?, ?, ?, 1, 0)`
    )
      .bind(legacy.user, legacy.user, placeholderEmail, novoHash)
      .run()
  }

  return c.json({ status: 'ok', message: 'Senha alterada com sucesso!' })
})

authProtectedRoutes.post('/test-alert-email', async (c) => {
  const username = c.get('username')
  try {
    const res = await processDailyAlertEmails(c.env, {
      targetUsername: username,
      forceSend: true,
    })
    if (res.enviados === 0) {
      return c.json({
        status: 'no_alerts',
        message:
          'Tudo em dia! Não há revisões ou documentos vencidos/próximos para enviar no momento (ou cadastre seu e-mail acima primeiro).',
      })
    }
    return c.json({
      status: 'sent',
      message: `Resumo enviado com sucesso com ${res.totalAlertas} alerta(s)!`,
    })
  } catch (err) {
    if (err instanceof MailNotConfiguredError) {
      return c.json({ error: err.message }, 503)
    }
    return c.json(
      { error: err instanceof Error ? err.message : 'Erro ao enviar e-mail de teste.' },
      500
    )
  }
})
