import { Hono } from 'hono'
import { getCurrentCarro } from '../context'
import {
  addMonthsISO,
  daysBetween,
  round2,
  todayISO,
  type AppEnv,
  type DespesaFixaRow,
} from '../types'

export const documentosRoutes = new Hono<AppEnv>()

const CATEGORIAS_VALIDAS = new Set([
  'IPVA',
  'LICENCIAMENTO',
  'SEGURO',
  'VISTORIA',
  'MULTA',
  'OUTROS',
])

function toDocumentoDto(row: DespesaFixaRow, hoje: string) {
  const dias = daysBetween(hoje, row.data_vencimento)
  let situacao: 'PAGO' | 'ATRASADO' | 'PROXIMO' | 'EM_DIA' = 'EM_DIA'
  if (row.status === 'PAGO') {
    situacao = 'PAGO'
  } else if (dias < 0) {
    situacao = 'ATRASADO'
  } else if (dias <= 30) {
    situacao = 'PROXIMO'
  }

  return {
    id: row.id,
    categoria: row.categoria,
    descricao: row.descricao,
    anoReferencia: row.ano_referencia,
    valor: round2(row.valor ?? 0),
    dataVencimento: row.data_vencimento,
    dataPagamento: row.data_pagamento,
    status: row.status as 'PENDENTE' | 'PAGO',
    situacao,
    diasParaVencimento: dias,
    parcelaAtual: row.parcela_atual,
    totalParcelas: row.total_parcelas,
    grupoParcelamento: row.grupo_parcelamento,
    incluirCustoKm: Boolean(row.incluir_custo_km),
    observacoes: row.observacoes,
  }
}

documentosRoutes.get('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const anoParam = c.req.query('ano')
  const hoje = todayISO()

  const ano = anoParam ? Number(anoParam) : null
  const sql =
    ano && Number.isFinite(ano)
      ? `SELECT * FROM despesa_fixa WHERE carro_id = ? AND ano_referencia = ? ORDER BY CASE WHEN status = 'PENDENTE' THEN 0 ELSE 1 END, data_vencimento ASC, id DESC`
      : `SELECT * FROM despesa_fixa WHERE carro_id = ? ORDER BY CASE WHEN status = 'PENDENTE' THEN 0 ELSE 1 END, data_vencimento ASC, id DESC`

  const stmt =
    ano && Number.isFinite(ano)
      ? c.env.DB.prepare(sql).bind(carro.id, ano)
      : c.env.DB.prepare(sql).bind(carro.id)

  const [{ results }, anosRes] = await Promise.all([
    stmt.all<DespesaFixaRow>(),
    c.env.DB.prepare(
      `SELECT DISTINCT ano_referencia AS ano FROM despesa_fixa WHERE carro_id = ? ORDER BY ano DESC`
    )
      .bind(carro.id)
      .all<{ ano: number }>(),
  ])

  const itens = results.map((r) => toDocumentoDto(r, hoje))
  const totalPago = round2(
    itens.filter((i) => i.status === 'PAGO').reduce((acc, i) => acc + i.valor, 0)
  )
  const totalPendente = round2(
    itens.filter((i) => i.status === 'PENDENTE').reduce((acc, i) => acc + i.valor, 0)
  )
  const qtdAtrasados = itens.filter((i) => i.situacao === 'ATRASADO').length
  const qtdProximos = itens.filter((i) => i.situacao === 'PROXIMO').length

  const currentYear = new Date().getFullYear()
  const anosSet = new Set<number>([currentYear, ...anosRes.results.map((r) => r.ano)])

  return c.json({
    itens,
    resumo: {
      totalPago,
      totalPendente,
      totalGeral: round2(totalPago + totalPendente),
      qtdAtrasados,
      qtdProximos,
    },
    anosDisponiveis: Array.from(anosSet).sort((a, b) => b - a),
  })
})

documentosRoutes.post('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const req = await c.req.json<{
    categoria?: string
    descricao?: string
    anoReferencia?: number
    valor?: number
    valorEhTotal?: boolean
    dataVencimento?: string
    dataPagamento?: string | null
    status?: 'PENDENTE' | 'PAGO'
    totalParcelas?: number
    incluirCustoKm?: boolean
    observacoes?: string | null
  }>()

  const categoriaRaw = (req.categoria || 'IPVA').trim().toUpperCase()
  const categoria = CATEGORIAS_VALIDAS.has(categoriaRaw) ? categoriaRaw : 'OUTROS'
  const descricao = (req.descricao || categoria).trim()
  const dataBase = req.dataVencimento || todayISO()
  const anoRef = req.anoReferencia || Number(dataBase.slice(0, 4)) || new Date().getFullYear()
  const totalParcelas = Math.min(24, Math.max(1, Math.floor(Number(req.totalParcelas) || 1)))
  const valorInformado = Number(req.valor) || 0
  if (valorInformado < 0) {
    return c.json({ error: 'O valor não pode ser negativo.' }, 400)
  }

  const valorParcela =
    totalParcelas > 1 && req.valorEhTotal
      ? round2(valorInformado / totalParcelas)
      : round2(valorInformado)

  const incluirCustoKm = req.incluirCustoKm === false ? 0 : 1
  const grupo = totalParcelas > 1 ? crypto.randomUUID() : null
  const criadosIds: number[] = []

  for (let i = 0; i < totalParcelas; i++) {
    const vencimento = i === 0 ? dataBase : addMonthsISO(dataBase, i)
    const statusParcela =
      req.status === 'PAGO' && (totalParcelas === 1 || i === 0) ? 'PAGO' : 'PENDENTE'
    const pagamentoParcela =
      statusParcela === 'PAGO' ? req.dataPagamento || todayISO() : null

    const res = await c.env.DB.prepare(
      `INSERT INTO despesa_fixa
         (carro_id, categoria, descricao, ano_referencia, valor, data_vencimento, data_pagamento, status, parcela_atual, total_parcelas, grupo_parcelamento, incluir_custo_km, observacoes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        carro.id,
        categoria,
        descricao,
        anoRef,
        valorParcela,
        vencimento,
        pagamentoParcela,
        statusParcela,
        i + 1,
        totalParcelas,
        grupo,
        incluirCustoKm,
        req.observacoes?.trim() || null
      )
      .run()

    criadosIds.push(Number(res.meta.last_row_id))
  }

  const first = await c.env.DB.prepare(`SELECT * FROM despesa_fixa WHERE id = ?`)
    .bind(criadosIds[0])
    .first<DespesaFixaRow>()

  return c.json(
    {
      criado: toDocumentoDto(first!, todayISO()),
      parcelasGeradas: criadosIds.length,
    },
    201
  )
})

documentosRoutes.patch('/:id/pagar', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const existing = await c.env.DB.prepare(`SELECT * FROM despesa_fixa WHERE id = ?`)
    .bind(id)
    .first<DespesaFixaRow>()

  if (!existing) return c.json({ error: 'Documento/despesa não encontrado.' }, 404)
  if (existing.carro_id !== carro.id) return c.json({ error: 'Acesso negado.' }, 403)

  const hoje = todayISO()
  const novoStatus = existing.status === 'PAGO' ? 'PENDENTE' : 'PAGO'
  const novaDataPag = novoStatus === 'PAGO' ? hoje : null

  await c.env.DB.prepare(
    `UPDATE despesa_fixa SET status = ?, data_pagamento = ? WHERE id = ?`
  )
    .bind(novoStatus, novaDataPag, id)
    .run()

  const updated = await c.env.DB.prepare(`SELECT * FROM despesa_fixa WHERE id = ?`)
    .bind(id)
    .first<DespesaFixaRow>()

  return c.json(toDocumentoDto(updated!, hoje))
})

documentosRoutes.put('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const existing = await c.env.DB.prepare(`SELECT * FROM despesa_fixa WHERE id = ?`)
    .bind(id)
    .first<DespesaFixaRow>()

  if (!existing) return c.json({ error: 'Documento/despesa não encontrado.' }, 404)
  if (existing.carro_id !== carro.id) return c.json({ error: 'Acesso negado.' }, 403)

  const req = await c.req.json<{
    categoria?: string
    descricao?: string
    anoReferencia?: number
    valor?: number
    dataVencimento?: string
    dataPagamento?: string | null
    status?: 'PENDENTE' | 'PAGO'
    incluirCustoKm?: boolean
    observacoes?: string | null
  }>()

  const categoriaRaw = req.categoria ? req.categoria.trim().toUpperCase() : existing.categoria
  const categoria = CATEGORIAS_VALIDAS.has(categoriaRaw) ? categoriaRaw : existing.categoria
  const descricao = req.descricao !== undefined ? req.descricao.trim() : existing.descricao
  const anoReferencia = req.anoReferencia ?? existing.ano_referencia
  const valor = req.valor !== undefined ? round2(Number(req.valor)) : existing.valor
  const dataVencimento = req.dataVencimento ?? existing.data_vencimento
  const status = req.status ?? (existing.status as 'PENDENTE' | 'PAGO')
  const dataPagamento =
    status === 'PAGO'
      ? req.dataPagamento !== undefined
        ? req.dataPagamento
        : existing.data_pagamento || todayISO()
      : null
  const incluirCustoKm =
    req.incluirCustoKm !== undefined ? (req.incluirCustoKm ? 1 : 0) : existing.incluir_custo_km
  const observacoes =
    req.observacoes !== undefined ? req.observacoes?.trim() || null : existing.observacoes

  await c.env.DB.prepare(
    `UPDATE despesa_fixa
     SET categoria = ?, descricao = ?, ano_referencia = ?, valor = ?, data_vencimento = ?,
         data_pagamento = ?, status = ?, incluir_custo_km = ?, observacoes = ?
     WHERE id = ?`
  )
    .bind(
      categoria,
      descricao,
      anoReferencia,
      valor,
      dataVencimento,
      dataPagamento,
      status,
      incluirCustoKm,
      observacoes,
      id
    )
    .run()

  const updated = await c.env.DB.prepare(`SELECT * FROM despesa_fixa WHERE id = ?`)
    .bind(id)
    .first<DespesaFixaRow>()

  return c.json(toDocumentoDto(updated!, todayISO()))
})

documentosRoutes.delete('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const existing = await c.env.DB.prepare(`SELECT carro_id FROM despesa_fixa WHERE id = ?`)
    .bind(id)
    .first<{ carro_id: number }>()

  if (!existing) return c.json({ error: 'Documento/despesa não encontrado.' }, 404)
  if (existing.carro_id !== carro.id) return c.json({ error: 'Acesso negado.' }, 403)

  await c.env.DB.prepare(`DELETE FROM despesa_fixa WHERE id = ?`).bind(id).run()
  return c.body(null, 204)
})
