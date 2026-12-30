import { connect } from 'cloudflare:sockets'
import type { Env } from './types'

export class MailNotConfiguredError extends Error {
  constructor(message = 'Serviço de e-mail (Gmail SMTP) ainda não configurado no servidor.') {
    super(message)
    this.name = 'MailNotConfiguredError'
  }
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

function wrapBase64(b64: string, width = 76): string {
  const lines: string[] = []
  for (let i = 0; i < b64.length; i += width) {
    lines.push(b64.slice(i, i + width))
  }
  return lines.join('\r\n')
}

function encodeMimeWord(text: string): string {
  return `=?UTF-8?B?${utf8ToBase64(text)}?=`
}

function escapeHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function sanitizeHeaderAddr(email: string): string {
  return email.replace(/[\r\n<>]/g, '').trim()
}

export function isMailConfigured(env: Env): boolean {
  return Boolean(env.MAIL_USERNAME?.trim() && env.MAIL_PASSWORD?.trim())
}

interface SmtpResponse {
  code: number
  lines: string[]
}

class SmtpClient {
  private socket: Socket
  private reader: ReadableStreamDefaultReader<Uint8Array>
  private writer: WritableStreamDefaultWriter<Uint8Array>
  private decoder = new TextDecoder()
  private encoder = new TextEncoder()
  private buffer = ''
  private timeoutMs = 15000

  constructor(host: string, port: number, useStartTls: boolean) {
    this.socket = connect(
      { hostname: host, port },
      {
        secureTransport: useStartTls ? 'starttls' : 'on',
        allowHalfOpen: false,
      }
    )
    this.reader = this.socket.readable.getReader()
    this.writer = this.socket.writable.getWriter()
  }

  private async readLine(): Promise<string> {
    const deadline = Date.now() + this.timeoutMs
    while (true) {
      const idx = this.buffer.indexOf('\n')
      if (idx !== -1) {
        const line = this.buffer.slice(0, idx).replace(/\r$/, '')
        this.buffer = this.buffer.slice(idx + 1)
        return line
      }

      const remaining = deadline - Date.now()
      if (remaining <= 0) {
        throw new Error('Timeout aguardando resposta do servidor SMTP.')
      }

      const result = await Promise.race([
        this.reader.read(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Timeout na leitura do socket SMTP.')), remaining)
        ),
      ])

      if (result.done) {
        if (this.buffer.length > 0) {
          const tail = this.buffer.replace(/\r$/, '')
          this.buffer = ''
          return tail
        }
        throw new Error('Conexão SMTP encerrada inesperadamente pelo servidor.')
      }

      this.buffer += this.decoder.decode(result.value, { stream: true })
    }
  }

  async readResponse(expectedCodes: number[]): Promise<SmtpResponse> {
    const lines: string[] = []
    let code = 0

    while (true) {
      const line = await this.readLine()
      lines.push(line)
      const match = /^(\d{3})([ -])/.exec(line)
      if (match) {
        code = Number(match[1])
        if (match[2] === ' ') {
          break
        }
      } else if (lines.length > 50) {
        throw new Error(`Resposta SMTP malformada: ${line}`)
      }
    }

    if (!expectedCodes.includes(code)) {
      throw new Error(`SMTP erro ${code}: ${lines.join(' | ')}`)
    }
    return { code, lines }
  }

  async sendLine(line: string): Promise<void> {
    await this.writer.write(this.encoder.encode(`${line}\r\n`))
  }

  async command(cmd: string, expectedCodes: number[]): Promise<SmtpResponse> {
    await this.sendLine(cmd)
    return this.readResponse(expectedCodes)
  }

  async upgradeToTls(): Promise<void> {
    this.reader.releaseLock()
    this.writer.releaseLock()
    this.buffer = ''
    this.socket = this.socket.startTls()
    this.reader = this.socket.readable.getReader()
    this.writer = this.socket.writable.getWriter()
  }

  async close(): Promise<void> {
    try {
      this.reader.releaseLock()
    } catch {
      // ignore
    }
    try {
      this.writer.releaseLock()
    } catch {
      // ignore
    }
    try {
      await this.socket.close()
    } catch {
      // ignore
    }
  }
}

async function sendSmtpHtmlEmail(
  env: Env,
  toEmail: string,
  subject: string,
  plainText: string,
  html: string
): Promise<void> {
  if (!isMailConfigured(env)) {
    throw new MailNotConfiguredError()
  }

  const host = (env.MAIL_HOST || 'smtp.gmail.com').trim()
  const parsedPort = Number(env.MAIL_PORT)
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465
  const useStartTls = port === 587
  const username = sanitizeHeaderAddr(env.MAIL_USERNAME!)
  // Remove espaços que o Google exibe nas Senhas de App (ex: "abcd efgh ijkl mnop")
  const password = env.MAIL_PASSWORD!.replace(/\s+/g, '')
  const dest = sanitizeHeaderAddr(toEmail)

  const boundary = `----=_DRM_${crypto.randomUUID().replace(/-/g, '')}`
  const msgDomain = username.includes('@') ? username.split('@')[1] : 'drm.local'
  const messageId = `<${crypto.randomUUID()}@${msgDomain}>`
  const dateHeader = new Date().toUTCString()

  const mimeMessage = [
    `From: ${encodeMimeWord('Capi Garage — Gestão Veicular')} <${username}>`,
    `To: <${dest}>`,
    `Subject: ${encodeMimeWord(subject)}`,
    `Date: ${dateHeader}`,
    `Message-ID: ${messageId}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    ``,
    `--${boundary}`,
    `Content-Type: text/plain; charset="UTF-8"`,
    `Content-Transfer-Encoding: base64`,
    ``,
    wrapBase64(utf8ToBase64(plainText)),
    ``,
    `--${boundary}`,
    `Content-Type: text/html; charset="UTF-8"`,
    `Content-Transfer-Encoding: base64`,
    ``,
    wrapBase64(utf8ToBase64(html)),
    ``,
    `--${boundary}--`,
    ``,
  ].join('\r\n')

  const client = new SmtpClient(host, port, useStartTls)
  try {
    await client.readResponse([220])
    await client.command('EHLO drm.cloudflare.workers', [250])

    if (useStartTls) {
      await client.command('STARTTLS', [220])
      await client.upgradeToTls()
      await client.command('EHLO drm.cloudflare.workers', [250])
    }

    await client.command('AUTH LOGIN', [334])
    await client.command(utf8ToBase64(username), [334])
    await client.command(utf8ToBase64(password), [235])

    await client.command(`MAIL FROM:<${username}>`, [250])
    await client.command(`RCPT TO:<${dest}>`, [250, 251])
    await client.command('DATA', [354])
    await client.sendLine(`${mimeMessage}\r\n.`)
    await client.readResponse([250])

    await client.command('QUIT', [221]).catch(() => {})
  } finally {
    await client.close()
  }
}

function montarHtmlEmail(
  titulo: string,
  saudacao: string,
  mensagem: string,
  codigo: string,
  rodape: string
): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background-color:#0a0a12;font-family:Inter,Arial,sans-serif;color:#e5e7eb;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#0a0a12;padding:32px 16px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background-color:#131322;border:1px solid #3b1464;border-radius:16px;padding:32px;">
          <tr>
            <td align="center" style="padding-bottom:20px;">
              <div style="display:inline-block;padding:10px 22px;border-radius:12px;background-color:#2e1065;border:1px solid #7e22ce;font-size:20px;font-weight:800;letter-spacing:1.5px;color:#ffffff;">
                Capi <span style="color:#c084fc;">Garage</span>
              </div>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom:12px;">
              <h1 style="margin:0;font-size:20px;color:#ffffff;">${titulo}</h1>
            </td>
          </tr>
          <tr>
            <td style="font-size:14px;line-height:1.6;color:#d1d5db;padding-bottom:20px;">
              <p style="margin:0 0 10px 0;">${saudacao}</p>
              <p style="margin:0;">${mensagem}</p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:16px 0 24px 0;">
              <div style="display:inline-block;padding:16px 32px;border-radius:12px;background-color:#0a0a12;border:2px solid #9333ea;font-size:32px;font-weight:800;letter-spacing:10px;color:#c084fc;">
                ${codigo}
              </div>
            </td>
          </tr>
          <tr>
            <td style="font-size:12px;line-height:1.5;color:#9ca3af;border-top:1px solid #2e1065;padding-top:16px;text-align:center;">
              ${rodape}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

export async function enviarCodigoVerificacao(
  env: Env,
  destino: string,
  nome: string,
  codigo: string
): Promise<void> {
  const assunto = `Capi Garage — Código de verificação: ${codigo}`
  const plainText = `Olá, ${nome}!\n\nUse o código abaixo para confirmar seu e-mail e ativar sua conta no Capi Garage — Gestão Veicular:\n\n${codigo}\n\nEste código expira em 15 minutos. Se você não solicitou este cadastro, ignore este e-mail.`
  const html = montarHtmlEmail(
    'Confirme seu cadastro no Capi Garage',
    `Olá, ${escapeHtml(nome)}!`,
    'Use o código abaixo para confirmar seu e-mail e ativar sua conta no <strong>Capi Garage — Gestão Veicular</strong>:',
    codigo,
    'Este código expira em 15 minutos. Se você não solicitou este cadastro, basta ignorar este e-mail.'
  )
  await sendSmtpHtmlEmail(env, destino, assunto, plainText, html)
}

export async function enviarCodigoRecuperacaoSenha(
  env: Env,
  destino: string,
  nome: string,
  codigo: string
): Promise<void> {
  const assunto = `Capi Garage — Recuperação de senha: ${codigo}`
  const plainText = `Olá, ${nome}!\n\nRecebemos um pedido para redefinir sua senha no Capi Garage. Use o código abaixo para criar uma nova senha:\n\n${codigo}\n\nEste código expira em 15 minutos. Se você não pediu a alteração, ignore este e-mail com segurança.`
  const html = montarHtmlEmail(
    'Recuperação de senha',
    `Olá, ${escapeHtml(nome)}!`,
    'Recebemos um pedido para redefinir sua senha no <strong>Capi Garage</strong>. Use o código abaixo para criar uma nova senha:',
    codigo,
    'Este código expira em 15 minutos. Se você não pediu a alteração, ignore este e-mail com segurança.'
  )
  await sendSmtpHtmlEmail(env, destino, assunto, plainText, html)
}

export interface AlertaEmailItem {
  veiculo: string
  tipo: 'MANUTENCAO' | 'DOCUMENTO' | 'GARANTIA'
  status: 'ATRASADO' | 'PROXIMO'
  titulo: string
  detalhe: string
}

export async function enviarResumoAlertasVeiculares(
  env: Env,
  destino: string,
  nome: string,
  itens: AlertaEmailItem[],
  appUrl = 'https://drm.famaproject.workers.dev'
): Promise<void> {
  const atrasados = itens.filter((i) => i.status === 'ATRASADO').length
  const assunto =
    atrasados > 0
      ? `Capi Garage — 🚨 ${atrasados} alerta(s) vencido(s) nos seus veículos`
      : `Capi Garage — 🔔 ${itens.length} revisão(ões) ou documento(s) próximos`

  const linhasTexto = itens.map(
    (i) =>
      `- [${i.status === 'ATRASADO' ? 'VENCIDO' : 'PRÓXIMO'}] ${i.veiculo} · ${i.titulo} (${i.detalhe})`
  )
  const plainText = `Olá, ${nome}!\n\nResumo automático dos seus veículos no Capi Garage:\n\n${linhasTexto.join('\n')}\n\nAcesse seu painel: ${appUrl}/alertas\n\nPara desativar estes avisos, acesse Minha Conta no aplicativo Capi Garage.`

  const cardsHtml = itens
    .map((i) => {
      const corBorda = i.status === 'ATRASADO' ? '#dc2626' : '#d97706'
      const corTexto = i.status === 'ATRASADO' ? '#fca5a5' : '#fcd34d'
      const label = i.status === 'ATRASADO' ? '🚨 VENCIDO / ATRASADO' : '⚠️ PRÓXIMO'
      return `<div style="margin-bottom:10px;padding:12px 14px;border-radius:10px;background-color:#0a0a12;border-left:4px solid ${corBorda};">
        <div style="font-size:11px;font-weight:700;color:${corTexto};margin-bottom:4px;">${label} · ${escapeHtml(i.veiculo)}</div>
        <div style="font-size:14px;font-weight:600;color:#ffffff;">${escapeHtml(i.titulo)}</div>
        <div style="font-size:12px;color:#9ca3af;margin-top:2px;">${escapeHtml(i.detalhe)}</div>
      </div>`
    })
    .join('')

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background-color:#0a0a12;font-family:Inter,Arial,sans-serif;color:#e5e7eb;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#0a0a12;padding:28px 14px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#131322;border:1px solid #3b1464;border-radius:16px;padding:28px;">
          <tr>
            <td align="center" style="padding-bottom:16px;">
              <div style="display:inline-block;padding:8px 20px;border-radius:12px;background-color:#2e1065;border:1px solid #7e22ce;font-size:18px;font-weight:800;letter-spacing:1.5px;color:#ffffff;">
                Capi <span style="color:#c084fc;">Garage</span>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding-bottom:16px;">
              <h1 style="margin:0 0 8px 0;font-size:18px;color:#ffffff;text-align:center;">Resumo de Revisões &amp; Documentos</h1>
              <p style="margin:0;font-size:13px;color:#d1d5db;text-align:center;">Olá, ${escapeHtml(nome)}! Confira os itens que pedem atenção:</p>
            </td>
          </tr>
          <tr>
            <td style="padding-bottom:20px;">
              ${cardsHtml}
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom:20px;">
              <a href="${appUrl}/alertas" style="display:inline-block;padding:12px 24px;border-radius:10px;background-color:#9333ea;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;">Abrir Capi Garage agora</a>
            </td>
          </tr>
          <tr>
            <td style="font-size:11px;line-height:1.5;color:#9ca3af;border-top:1px solid #2e1065;padding-top:14px;text-align:center;">
              Você pode gerenciar ou pausar os alertas automáticos em <strong>Minha Conta</strong> dentro do app Capi Garage.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

  await sendSmtpHtmlEmail(env, destino, assunto, plainText, html)
}
