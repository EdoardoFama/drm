import { Hono } from 'hono'
import { getCurrentCarro, getUltimaTrocaPorPeca } from '../context'
import { readBinaryFile } from '../storage'
import { recalcularKmAbsoluto } from './combustivel'
import {
  addMonthsISO,
  daysBetween,
  round2,
  todayISO,
  type AbastecimentoRow,
  type AppEnv,
  type CarroRow,
  type DespesaFixaRow,
  type DossieCompartilhadoRow,
  type LeituraKmRow,
  type PecaJoinedRow,
  type TrocaJoinedRow,
} from '../types'

function gerarShareToken(): string {
  const bytes = new Uint8Array(18)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function isExpired(expiraEm: string | null): boolean {
  if (!expiraEm) return false
  const ms = Date.parse(expiraEm)
  return Number.isFinite(ms) && Date.now() > ms
}

// ---- Rotas autenticadas do dono do veículo (/api/dossie-share) ----
export const dossieShareRoutes = new Hono<AppEnv>()

dossieShareRoutes.get('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const share = await c.env.DB.prepare(
    `SELECT * FROM dossie_compartilhado WHERE carro_id = ? AND ativo = 1 ORDER BY id DESC LIMIT 1`
  )
    .bind(carro.id)
    .first<DossieCompartilhadoRow>()

  if (!share || isExpired(share.expira_em)) {
    return c.json({ ativo: false })
  }

  return c.json({
    ativo: true,
    token: share.token,
    ocultarValores: Boolean(share.ocultar_valores),
    expiraEm: share.expira_em,
    acessos: share.acessos,
    criadoEm: share.criado_em,
  })
})

dossieShareRoutes.post('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const req = await c.req
    .json<{
      ocultarValores?: boolean
      diasValidade?: number | null
      regenerarToken?: boolean
    }>()
    .catch(
      (): {
        ocultarValores?: boolean
        diasValidade?: number | null
        regenerarToken?: boolean
      } => ({})
    )

  const ocultar = req.ocultarValores ? 1 : 0
  const dias = req.diasValidade != null ? Number(req.diasValidade) : null
  const expiraEm =
    dias && Number.isFinite(dias) && dias > 0
      ? new Date(Date.now() + dias * 86400_000).toISOString()
      : null

  const existente = await c.env.DB.prepare(
    `SELECT * FROM dossie_compartilhado WHERE carro_id = ? AND ativo = 1 ORDER BY id DESC LIMIT 1`
  )
    .bind(carro.id)
    .first<DossieCompartilhadoRow>()

  if (existente && !isExpired(existente.expira_em) && !req.regenerarToken) {
    await c.env.DB.prepare(
      `UPDATE dossie_compartilhado SET ocultar_valores = ?, expira_em = ? WHERE id = ?`
    )
      .bind(ocultar, expiraEm, existente.id)
      .run()

    return c.json({
      ativo: true,
      token: existente.token,
      ocultarValores: Boolean(ocultar),
      expiraEm,
      acessos: existente.acessos,
      criadoEm: existente.criado_em,
    })
  }

  // Desativa links anteriores e gera novo token criptográfico
  await c.env.DB.prepare(`UPDATE dossie_compartilhado SET ativo = 0 WHERE carro_id = ?`)
    .bind(carro.id)
    .run()

  const novoToken = gerarShareToken()
  await c.env.DB.prepare(
    `INSERT INTO dossie_compartilhado (carro_id, token, ocultar_valores, ativo, expira_em)
     VALUES (?, ?, ?, 1, ?)`
  )
    .bind(carro.id, novoToken, ocultar, expiraEm)
    .run()

  return c.json(
    {
      ativo: true,
      token: novoToken,
      ocultarValores: Boolean(ocultar),
      expiraEm,
      acessos: 0,
      criadoEm: new Date().toISOString(),
    },
    201
  )
})

dossieShareRoutes.delete('/', async (c) => {
  const carro = await getCurrentCarro(c)
  await c.env.DB.prepare(`UPDATE dossie_compartilhado SET ativo = 0 WHERE carro_id = ?`)
    .bind(carro.id)
    .run()
  return c.json({ ativo: false, message: 'Link público revogado com sucesso.' })
})

// ---- Rotas públicas somente-leitura (/api/public/dossie/:token) ----
export const dossiePublicRoutes = new Hono<AppEnv>()

async function resolveActiveShare(
  db: D1Database,
  rawToken: string
): Promise<{ share: DossieCompartilhadoRow; carro: CarroRow } | null> {
  const token = (rawToken || '').trim().toLowerCase()
  if (!/^[a-f0-9]{24,64}$/.test(token)) return null

  const share = await db
    .prepare(`SELECT * FROM dossie_compartilhado WHERE token = ? AND ativo = 1 LIMIT 1`)
    .bind(token)
    .first<DossieCompartilhadoRow>()

  if (!share || isExpired(share.expira_em)) return null

  const carro = await db
    .prepare(`SELECT * FROM carro WHERE id = ?`)
    .bind(share.carro_id)
    .first<CarroRow>()

  if (!carro) return null
  return { share, carro }
}

dossiePublicRoutes.get('/dossie/:token/foto', async (c) => {
  const found = await resolveActiveShare(c.env.DB, c.req.param('token'))
  if (!found || !found.carro.foto_path) return c.notFound()

  const stored = await readBinaryFile(c.env, found.carro.foto_path)
  if (!stored) return c.notFound()

  return new Response(stored.data, {
    headers: {
      'Content-Type': stored.contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=300',
    },
  })
})

dossiePublicRoutes.get('/dossie/:token', async (c) => {
  const db = c.env.DB
  const found = await resolveActiveShare(db, c.req.param('token'))
  if (!found) {
    return c.json({ error: 'Este link de dossiê não existe, foi revogado ou expirou.' }, 404)
  }

  const { share, carro } = found
  const ocultarValores = Boolean(share.ocultar_valores)
  const hoje = todayISO()
  const tipoVeiculo = (carro.tipo_veiculo || 'CARRO').toUpperCase()

  await db
    .prepare(`UPDATE dossie_compartilhado SET acessos = acessos + 1 WHERE id = ?`)
    .bind(share.id)
    .run()
    .catch(() => {})

  const [trocasRes, abastsRes, leiturasRes, ultimaPorPeca, pecasRes, docsRes] = await Promise.all([
    db
      .prepare(
        `SELECT t.*, p.nome AS peca_nome, cp.nome AS categoria_nome
         FROM troca t
         JOIN peca p ON p.id = t.peca_id
         JOIN categoria_peca cp ON cp.id = p.categoria_id
         WHERE t.carro_id = ?
         ORDER BY t.data_troca DESC, t.id DESC`
      )
      .bind(carro.id)
      .all<TrocaJoinedRow>(),

    db
      .prepare(`SELECT * FROM abastecimento WHERE carro_id = ? ORDER BY data ASC, id ASC`)
      .bind(carro.id)
      .all<AbastecimentoRow>(),

    db
      .prepare(`SELECT * FROM leitura_km WHERE carro_id = ? ORDER BY data DESC, id DESC`)
      .bind(carro.id)
      .all<LeituraKmRow>(),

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

    db
      .prepare(
        `SELECT * FROM despesa_fixa WHERE carro_id = ? ORDER BY data_vencimento DESC, id DESC LIMIT 20`
      )
      .bind(carro.id)
      .all<DespesaFixaRow>()
      .catch(() => ({ results: [] as DespesaFixaRow[] })),
  ])

  // Consumo médio km/L
  const abastsCalc = recalcularKmAbsoluto(abastsRes.results)
  let ant: (typeof abastsCalc)[number] | null = null
  let somaKmL = 0
  let countKmL = 0
  let totalLitros = 0
  let totalCombustivel = 0

  for (const a of abastsCalc) {
    totalLitros += a.litros ?? 0
    totalCombustivel += a.valor_total ?? 0
    if (
      ant != null &&
      a.kmCalculado != null &&
      ant.kmCalculado != null &&
      a.kmCalculado > ant.kmCalculado &&
      a.litros != null &&
      a.litros > 0
    ) {
      somaKmL += round2((a.kmCalculado - ant.kmCalculado) / a.litros)
      countKmL++
    }
    ant = a
  }
  const consumoMedio = countKmL > 0 ? round2(somaKmL / countKmL) : 0

  // Ritmo médio km/mês
  let kmPorMesMedio: number | null = null
  if (leiturasRes.results.length >= 2) {
    const rec = leiturasRes.results[0]
    const antL = leiturasRes.results[leiturasRes.results.length - 1]
    const dias = daysBetween(antL.data, rec.data)
    if (dias > 0) kmPorMesMedio = Math.round(((rec.km - antL.km) / dias) * 30)
  }

  // Status preventivo resumido
  const revisoesPreventivas = []
  for (const peca of pecasRes.results) {
    const ultima = ultimaPorPeca.get(peca.id)
    if (!ultima) continue

    let diasParaProximo: number | null = null
    if (peca.intervalo_meses != null && ultima.data_troca) {
      diasParaProximo = daysBetween(hoje, addMonthsISO(ultima.data_troca, peca.intervalo_meses))
    }
    let kmParaProximo: number | null = null
    if (peca.intervalo_km != null && ultima.km != null) {
      kmParaProximo = ultima.km + peca.intervalo_km - (carro.km_atual ?? 0)
    }

    const atrasado =
      (diasParaProximo != null && diasParaProximo < 0) ||
      (kmParaProximo != null && kmParaProximo < 0)
    const proximo =
      !atrasado &&
      ((diasParaProximo != null && diasParaProximo <= 30) ||
        (kmParaProximo != null && kmParaProximo <= 1000))

    revisoesPreventivas.push({
      pecaNome: peca.nome,
      categoriaNome: peca.categoria_nome,
      ultimaTroca: ultima.data_troca,
      ultimoKm: ultima.km,
      status: atrasado ? 'ATRASADO' : proximo ? 'PROXIMO' : 'OK',
    })
  }

  const totalCompras = round2(
    trocasRes.results
      .filter((t) => t.tipo === 'COMPRA')
      .reduce((acc, t) => acc + (t.valor ?? 0), 0)
  )
  const totalServicos = round2(
    trocasRes.results
      .filter((t) => t.tipo === 'SERVICO')
      .reduce((acc, t) => acc + (t.valor ?? 0) + (t.mao_de_obra ?? 0), 0)
  )
  const totalDocumentos = round2(
    docsRes.results.reduce((acc, d) => acc + (d.valor ?? 0), 0)
  )

  return c.json({
    geradoEm: new Date().toISOString(),
    ocultarValores,
    expiraEm: share.expira_em,
    carro: {
      modelo: carro.modelo,
      ano: carro.ano,
      motor: carro.motor ?? '',
      versao: carro.versao ?? '',
      placa: carro.placa ?? '',
      cor: carro.cor ?? '',
      kmAtual: carro.km_atual ?? 0,
      tipoVeiculo,
      observacoes: carro.observacoes ?? '',
      fotoUrl: carro.foto_path ? `/api/public/dossie/${share.token}/foto` : null,
    },
    metricas: {
      consumoMedio,
      totalLitros: round2(totalLitros),
      totalAbastecimentos: abastsRes.results.length,
      kmPorMesMedio,
    },
    financeiro: ocultarValores
      ? null
      : {
          totalCompras,
          totalServicos,
          totalCombustivel: round2(totalCombustivel),
          totalDocumentos,
          totalGeral: round2(totalCompras + totalServicos + totalCombustivel + totalDocumentos),
        },
    revisoesPreventivas,
    documentos: docsRes.results.map((d) => ({
      id: d.id,
      categoria: d.categoria,
      descricao: d.descricao,
      anoReferencia: d.ano_referencia,
      dataVencimento: d.data_vencimento,
      status: d.status,
      parcelaAtual: d.parcela_atual,
      totalParcelas: d.total_parcelas,
      valor: ocultarValores ? null : round2(d.valor ?? 0),
    })),
    historico: trocasRes.results.map((t) => ({
      id: t.id,
      tipo: t.tipo,
      dataTroca: t.data_troca,
      pecaNome: t.peca_nome,
      categoriaNome: t.categoria_nome,
      km: t.km,
      fornecedor: t.fornecedor,
      garantiaMeses: t.garantia_meses,
      observacoes: t.observacoes,
      valor: ocultarValores ? null : round2(t.valor ?? 0),
      maoDeObra: ocultarValores ? null : round2(t.mao_de_obra ?? 0),
    })),
  })
})
