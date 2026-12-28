import { getUltimaTrocaPorPeca } from './context'
import {
  enviarResumoAlertasVeiculares,
  isMailConfigured,
  MailNotConfiguredError,
  type AlertaEmailItem,
} from './email'
import { logEvent } from './security'
import {
  addMonthsISO,
  daysBetween,
  todayISO,
  type CarroRow,
  type DespesaFixaRow,
  type Env,
  type PecaJoinedRow,
  type TrocaJoinedRow,
  type UsuarioRow,
} from './types'

export interface ComputedAlertItem extends AlertaEmailItem {
  carroId: number
  dedupKey: string
}

export async function collectAlertsForCarro(
  db: D1Database,
  carro: CarroRow,
  hoje = todayISO()
): Promise<ComputedAlertItem[]> {
  const veiculoNome = `${carro.modelo}${carro.ano ? ` ${carro.ano}` : ''}`
  const tipoVeiculo = (carro.tipo_veiculo || 'CARRO').toUpperCase()
  const kmAtual = carro.km_atual ?? 0
  const alerts: ComputedAlertItem[] = []

  // 1. Alertas de manutenção preventiva (peças com intervalo_km ou intervalo_meses)
  const [ultimaPorPeca, pecasRes] = await Promise.all([
    getUltimaTrocaPorPeca(db, carro.id),
    db
      .prepare(
        `SELECT p.*, cp.nome AS categoria_nome
         FROM peca p
         JOIN categoria_peca cp ON cp.id = p.categoria_id
         WHERE UPPER(COALESCE(p.tipo_veiculo, 'CARRO')) IN (?, 'TODOS')
           AND (p.usuario_dono IS NULL OR LOWER(p.usuario_dono) = LOWER(?))
           AND (p.intervalo_km IS NOT NULL OR p.intervalo_meses IS NOT NULL)
         ORDER BY p.nome ASC`
      )
      .bind(tipoVeiculo, carro.usuario)
      .all<PecaJoinedRow>(),
  ])

  for (const peca of pecasRes.results) {
    const ultima = ultimaPorPeca.get(peca.id)
    if (!ultima) continue

    let diasParaProximo: number | null = null
    let proximaData: string | null = null
    if (peca.intervalo_meses != null && ultima.data_troca) {
      proximaData = addMonthsISO(ultima.data_troca, peca.intervalo_meses)
      diasParaProximo = daysBetween(hoje, proximaData)
    }

    let kmParaProximo: number | null = null
    let proximoKm: number | null = null
    if (peca.intervalo_km != null && ultima.km != null) {
      proximoKm = ultima.km + peca.intervalo_km
      kmParaProximo = proximoKm - kmAtual
    }

    const atrasado =
      (diasParaProximo != null && diasParaProximo < 0) ||
      (kmParaProximo != null && kmParaProximo < 0)
    const proximo =
      !atrasado &&
      ((diasParaProximo != null && diasParaProximo <= 30) ||
        (kmParaProximo != null && kmParaProximo <= 1000))

    if (!atrasado && !proximo) continue

    const status: 'ATRASADO' | 'PROXIMO' = atrasado ? 'ATRASADO' : 'PROXIMO'
    const partes: string[] = []
    if (kmParaProximo != null && proximoKm != null) {
      partes.push(
        kmParaProximo < 0
          ? `${Math.abs(kmParaProximo).toLocaleString('pt-BR')} km vencido (meta ${proximoKm.toLocaleString('pt-BR')} km)`
          : `faltam ${kmParaProximo.toLocaleString('pt-BR')} km`
      )
    }
    if (diasParaProximo != null && proximaData != null) {
      partes.push(
        diasParaProximo < 0
          ? `${Math.abs(diasParaProximo)} dias vencido`
          : `vence em ${diasParaProximo} dias`
      )
    }

    // Chave semanal para ATRASADO e única por ciclo para PROXIMO
    const weekTag = hoje.slice(0, 8) + String(Math.floor(Number(hoje.slice(8, 10)) / 7))
    const dedupKey = `manut:${peca.id}:${ultima.id}:${status}:${status === 'ATRASADO' ? weekTag : 'once'}`

    alerts.push({
      carroId: carro.id,
      veiculo: veiculoNome,
      tipo: 'MANUTENCAO',
      status,
      titulo: peca.nome,
      detalhe: partes.join(' · ') || peca.categoria_nome,
      dedupKey,
    })
  }

  // 2. Documentos & Custos Fixos pendentes (IPVA, Licenciamento, Seguro, etc.)
  try {
    const { results: docs } = await db
      .prepare(
        `SELECT * FROM despesa_fixa
         WHERE carro_id = ? AND status = 'PENDENTE'
         ORDER BY data_vencimento ASC`
      )
      .bind(carro.id)
      .all<DespesaFixaRow>()

    for (const d of docs) {
      const dias = daysBetween(hoje, d.data_vencimento)
      if (dias > 15) continue
      const status: 'ATRASADO' | 'PROXIMO' = dias < 0 ? 'ATRASADO' : 'PROXIMO'
      const parc = d.total_parcelas > 1 ? ` (${d.parcela_atual}/${d.total_parcelas})` : ''
      const valorFmt = `R$ ${(d.valor ?? 0).toFixed(2).replace('.', ',')}`
      const detalhe =
        dias < 0
          ? `Vencido há ${Math.abs(dias)} dia(s) (${d.data_vencimento.split('-').reverse().join('/')}) · ${valorFmt}`
          : dias === 0
            ? `Vence HOJE · ${valorFmt}`
            : `Vence em ${dias} dia(s) (${d.data_vencimento.split('-').reverse().join('/')}) · ${valorFmt}`

      const weekTag = hoje.slice(0, 8) + String(Math.floor(Number(hoje.slice(8, 10)) / 7))
      const dedupKey = `doc:${d.id}:${status}:${status === 'ATRASADO' ? weekTag : d.data_vencimento}`

      alerts.push({
        carroId: carro.id,
        veiculo: veiculoNome,
        tipo: 'DOCUMENTO',
        status,
        titulo: `${d.categoria}: ${d.descricao}${parc}`,
        detalhe,
        dedupKey,
      })
    }
  } catch {
    // Tabela despesa_fixa pode ainda não existir antes da migration 0004
  }

  // 3. Garantias ativas prestes a vencer (<= 15 dias)
  const { results: servicosGarantia } = await db
    .prepare(
      `SELECT t.*, p.nome AS peca_nome, cp.nome AS categoria_nome
       FROM troca t
       JOIN peca p ON p.id = t.peca_id
       JOIN categoria_peca cp ON cp.id = p.categoria_id
       WHERE t.carro_id = ? AND t.tipo = 'SERVICO' AND t.garantia_meses IS NOT NULL AND t.garantia_meses > 0`
    )
    .bind(carro.id)
    .all<TrocaJoinedRow>()

  for (const s of servicosGarantia) {
    const validaAte = addMonthsISO(s.data_troca, s.garantia_meses!)
    const dias = daysBetween(hoje, validaAte)
    if (dias < 0 || dias > 15) continue
    alerts.push({
      carroId: carro.id,
      veiculo: veiculoNome,
      tipo: 'GARANTIA',
      status: 'PROXIMO',
      titulo: `Garantia expirando: ${s.peca_nome}`,
      detalhe: `Expira em ${dias} dia(s) (${validaAte.split('-').reverse().join('/')})`,
      dedupKey: `gar:${s.id}:${validaAte}`,
    })
  }

  alerts.sort((a, b) => (a.status === 'ATRASADO' ? 0 : 1) - (b.status === 'ATRASADO' ? 0 : 1))
  return alerts
}

export async function processDailyAlertEmails(
  env: Env,
  options?: { targetUsername?: string; forceSend?: boolean }
): Promise<{ enviados: number; totalAlertas: number; skippedReason?: string }> {
  if (!isMailConfigured(env)) {
    if (options?.forceSend) {
      throw new MailNotConfiguredError()
    }
    logEvent('info', 'cron_alerts_skipped_mail_not_configured')
    return { enviados: 0, totalAlertas: 0, skippedReason: 'mail_not_configured' }
  }

  const db = env.DB
  const hoje = todayISO()

  const userQuery = options?.targetUsername
    ? db
        .prepare(
          `SELECT * FROM usuario WHERE LOWER(username) = LOWER(?) AND email IS NOT NULL AND TRIM(email) <> '' LIMIT 1`
        )
        .bind(options.targetUsername)
    : db.prepare(
        `SELECT * FROM usuario WHERE COALESCE(receber_alertas_email, 1) = 1 AND email IS NOT NULL AND TRIM(email) <> ''`
      )

  const { results: usuarios } = await userQuery.all<UsuarioRow>()
  let enviados = 0
  let totalAlertas = 0

  for (const user of usuarios) {
    const { results: carros } = await db
      .prepare(`SELECT * FROM carro WHERE LOWER(usuario) = LOWER(?) ORDER BY id ASC`)
      .bind(user.username)
      .all<CarroRow>()

    if (carros.length === 0) continue

    const itensParaEnviar: ComputedAlertItem[] = []

    for (const carro of carros) {
      const alerts = await collectAlertsForCarro(db, carro, hoje)
      for (const item of alerts) {
        if (!options?.forceSend) {
          const jaEnviado = await db
            .prepare(
              `SELECT id FROM notificacao_alerta_log WHERE carro_id = ? AND chave_alerta = ? LIMIT 1`
            )
            .bind(carro.id, item.dedupKey)
            .first<{ id: number }>()
          if (jaEnviado) continue
        }
        itensParaEnviar.push(item)
      }
    }

    if (itensParaEnviar.length === 0) continue

    try {
      await enviarResumoAlertasVeiculares(
        env,
        user.email,
        user.nome || user.username,
        itensParaEnviar
      )
      enviados++
      totalAlertas += itensParaEnviar.length

      if (!options?.forceSend) {
        for (const item of itensParaEnviar) {
          await db
            .prepare(
              `INSERT OR IGNORE INTO notificacao_alerta_log (carro_id, chave_alerta) VALUES (?, ?)`
            )
            .bind(item.carroId, item.dedupKey)
            .run()
        }
      }
    } catch (err) {
      logEvent('error', 'cron_alert_email_failed', {
        username: user.username,
        message: err instanceof Error ? err.message : String(err),
      })
      if (options?.forceSend) throw err
    }
  }

  logEvent('info', 'cron_alerts_completed', { enviados, totalAlertas })
  return { enviados, totalAlertas }
}
