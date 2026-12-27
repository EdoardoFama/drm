import { Hono } from 'hono'
import { getCurrentCarro } from '../context'
import { collectAlertsForCarro } from '../cronAlerts'
import { recalcularKmAbsoluto } from './combustivel'
import { round2, type AbastecimentoRow, type AppEnv } from '../types'

export const dashboardRoutes = new Hono<AppEnv>()

dashboardRoutes.get('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const carroId = carro.id

  const currentYear = new Date().getFullYear()
  const anoParam = c.req.query('ano')
  const mesParam = c.req.query('mes')

  const anoFiltro = anoParam ? Number(anoParam) : currentYear
  const mes = mesParam ? Number(mesParam) : null

  let inicio: string
  let fim: string
  if (mes != null && mes >= 1 && mes <= 12) {
    const mesStr = String(mes).padStart(2, '0')
    const lastDay = new Date(Date.UTC(anoFiltro, mes, 0)).getUTCDate()
    inicio = `${anoFiltro}-${mesStr}-01`
    fim = `${anoFiltro}-${mesStr}-${String(lastDay).padStart(2, '0')}`
  } else {
    inicio = `${anoFiltro}-01-01`
    fim = `${anoFiltro}-12-31`
  }

  const db = c.env.DB

  const [
    totaisRow,
    ultimasRes,
    porCatRes,
    porCatComprasRes,
    porCatServicosRes,
    anosRes,
    fornecedoresRes,
    kmRangeRow,
    absPeriodoRow,
    allAbsRes,
    docsPeriodoRow,
    alertsList,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT
           COALESCE(SUM(COALESCE(valor, 0) + COALESCE(mao_de_obra, 0)), 0) AS total_periodo,
           COALESCE(SUM(CASE WHEN tipo = 'COMPRA' THEN COALESCE(valor, 0) + COALESCE(mao_de_obra, 0) ELSE 0 END), 0) AS total_compras,
           COALESCE(SUM(CASE WHEN tipo = 'SERVICO' THEN COALESCE(valor, 0) + COALESCE(mao_de_obra, 0) ELSE 0 END), 0) AS total_servicos
         FROM troca
         WHERE carro_id = ? AND data_troca BETWEEN ? AND ?`
      )
      .bind(carroId, inicio, fim)
      .first<{ total_periodo: number; total_compras: number; total_servicos: number }>(),

    db
      .prepare(
        `SELECT t.id, p.nome AS peca_nome, cp.nome AS categoria_nome, t.data_troca, t.valor, t.mao_de_obra, t.km
         FROM troca t
         JOIN peca p ON p.id = t.peca_id
         JOIN categoria_peca cp ON cp.id = p.categoria_id
         WHERE t.carro_id = ? AND t.data_troca BETWEEN ? AND ?
         ORDER BY t.data_troca DESC, t.id DESC
         LIMIT 5`
      )
      .bind(carroId, inicio, fim)
      .all<{
        id: number
        peca_nome: string
        categoria_nome: string
        data_troca: string
        valor: number
        mao_de_obra: number | null
        km: number | null
      }>(),

    db
      .prepare(
        `SELECT cp.nome AS categoria, COALESCE(SUM(t.valor), 0) + COALESCE(SUM(t.mao_de_obra), 0) AS total
         FROM troca t
         JOIN peca p ON p.id = t.peca_id
         JOIN categoria_peca cp ON cp.id = p.categoria_id
         WHERE t.carro_id = ? AND t.data_troca BETWEEN ? AND ?
         GROUP BY cp.nome
         ORDER BY total DESC`
      )
      .bind(carroId, inicio, fim)
      .all<{ categoria: string; total: number }>(),

    db
      .prepare(
        `SELECT cp.nome AS categoria, COALESCE(SUM(t.valor), 0) + COALESCE(SUM(t.mao_de_obra), 0) AS total
         FROM troca t
         JOIN peca p ON p.id = t.peca_id
         JOIN categoria_peca cp ON cp.id = p.categoria_id
         WHERE t.carro_id = ? AND t.data_troca BETWEEN ? AND ? AND t.tipo = 'COMPRA'
         GROUP BY cp.nome
         ORDER BY total DESC`
      )
      .bind(carroId, inicio, fim)
      .all<{ categoria: string; total: number }>(),

    db
      .prepare(
        `SELECT cp.nome AS categoria, COALESCE(SUM(t.valor), 0) + COALESCE(SUM(t.mao_de_obra), 0) AS total
         FROM troca t
         JOIN peca p ON p.id = t.peca_id
         JOIN categoria_peca cp ON cp.id = p.categoria_id
         WHERE t.carro_id = ? AND t.data_troca BETWEEN ? AND ? AND t.tipo = 'SERVICO'
         GROUP BY cp.nome
         ORDER BY total DESC`
      )
      .bind(carroId, inicio, fim)
      .all<{ categoria: string; total: number }>(),

    db
      .prepare(
        `SELECT DISTINCT CAST(SUBSTR(data_troca, 1, 4) AS INTEGER) AS ano
         FROM troca
         WHERE carro_id = ?
         ORDER BY ano DESC`
      )
      .bind(carroId)
      .all<{ ano: number }>(),

    db
      .prepare(
        `SELECT fornecedor, COALESCE(SUM(valor), 0) + COALESCE(SUM(mao_de_obra), 0) AS total, COUNT(*) AS quantidade
         FROM troca
         WHERE carro_id = ? AND fornecedor IS NOT NULL AND TRIM(fornecedor) <> ''
           AND data_troca BETWEEN ? AND ?
         GROUP BY fornecedor
         ORDER BY total DESC
         LIMIT 5`
      )
      .bind(carroId, inicio, fim)
      .all<{ fornecedor: string; total: number; quantidade: number }>(),

    db
      .prepare(
        `SELECT MIN(km) AS km_min, MAX(km) AS km_max
         FROM troca
         WHERE carro_id = ? AND data_troca BETWEEN ? AND ? AND km IS NOT NULL AND km > 0`
      )
      .bind(carroId, inicio, fim)
      .first<{ km_min: number | null; km_max: number | null }>(),

    db
      .prepare(
        `SELECT COALESCE(SUM(valor_total), 0) AS total_combustivel
         FROM abastecimento
         WHERE carro_id = ? AND data BETWEEN ? AND ?`
      )
      .bind(carroId, inicio, fim)
      .first<{ total_combustivel: number }>(),

    db
      .prepare(`SELECT * FROM abastecimento WHERE carro_id = ? ORDER BY data ASC, id ASC`)
      .bind(carroId)
      .all<AbastecimentoRow>(),

    db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN incluir_custo_km = 1 THEN valor ELSE 0 END), 0) AS total_custo_km,
           COALESCE(SUM(valor), 0) AS total_docs
         FROM despesa_fixa
         WHERE carro_id = ? AND data_vencimento BETWEEN ? AND ?`
      )
      .bind(carroId, inicio, fim)
      .first<{ total_custo_km: number; total_docs: number }>()
      .catch(() => ({ total_custo_km: 0, total_docs: 0 })),

    collectAlertsForCarro(db, carro).catch(() => []),
  ])

  const totalPeriodo = round2(totaisRow?.total_periodo ?? 0)
  const totalCompras = round2(totaisRow?.total_compras ?? 0)
  const totalServicos = round2(totaisRow?.total_servicos ?? 0)
  const totalCombustivel = round2(absPeriodoRow?.total_combustivel ?? 0)
  const totalDocumentos = round2(docsPeriodoRow?.total_docs ?? 0)
  const totalDocumentosCustoKm = round2(docsPeriodoRow?.total_custo_km ?? 0)

  const anosSet = new Set<number>([currentYear, ...anosRes.results.map((r) => r.ano)])
  for (const a of allAbsRes.results) {
    const y = Number(a.data?.slice(0, 4))
    if (Number.isFinite(y) && y > 1980) anosSet.add(y)
  }
  const anosDisponiveis = Array.from(anosSet).sort((a, b) => b - a)

  const kmMin = kmRangeRow?.km_min ?? null
  const kmMax = kmRangeRow?.km_max ?? null
  const kmRodados = kmMin != null && kmMax != null && kmMax > kmMin ? kmMax - kmMin : null
  const custo =
    kmRodados != null && kmRodados > 0
      ? round2((totalPeriodo + totalDocumentosCustoKm) / kmRodados)
      : 0

  const absCalc = recalcularKmAbsoluto(allAbsRes.results)
  let kmAtualCombustivel: number | null = null
  for (const a of absCalc) {
    if (a.kmCalculado != null) kmAtualCombustivel = a.kmCalculado
  }

  // Se o maior KM calculado nos abastecimentos passou do hodômetro salvo, sincroniza automaticamente
  let kmAtualFinal = carro.km_atual ?? 0
  if (kmAtualCombustivel != null && kmAtualCombustivel > kmAtualFinal) {
    kmAtualFinal = Math.round(kmAtualCombustivel)
    await db
      .prepare(`UPDATE carro SET km_atual = ? WHERE id = ?`)
      .bind(kmAtualFinal, carroId)
      .run()
      .catch(() => {})
  }

  const atrasadosCount = alertsList.filter((a) => a.status === 'ATRASADO').length
  const proximosCount = alertsList.filter((a) => a.status === 'PROXIMO').length

  return c.json({
    carro: {
      id: carro.id,
      modelo: carro.modelo,
      ano: carro.ano,
      motor: carro.motor ?? '',
      versao: carro.versao ?? '',
      kmAtual: kmAtualFinal,
      tipoVeiculo: carro.tipo_veiculo || 'CARRO',
    },
    ano: anoFiltro,
    mes,
    totalPeriodo,
    totalCompras,
    totalServicos,
    ultimasTrocas: ultimasRes.results.map((t) => ({
      id: t.id,
      pecaNome: t.peca_nome,
      categoriaNome: t.categoria_nome,
      dataTroca: t.data_troca,
      valor: t.valor,
      maoDeObra: t.mao_de_obra ?? 0,
      km: t.km,
    })),
    porCategoria: porCatRes.results.map((r) => ({ categoria: r.categoria, total: round2(r.total) })),
    porCategoriaCompras: porCatComprasRes.results.map((r) => ({
      categoria: r.categoria,
      total: round2(r.total),
    })),
    porCategoriaServicos: porCatServicosRes.results.map((r) => ({
      categoria: r.categoria,
      total: round2(r.total),
    })),
    anosDisponiveis,
    rankingFornecedores: fornecedoresRes.results.map((f) => ({
      fornecedor: f.fornecedor,
      total: round2(f.total),
      quantidade: f.quantidade,
    })),
    custoPorKm: { custo, kmRodados },
    totalCombustivel,
    totalDocumentos,
    kmAtualCombustivel,
    resumoAlertas: {
      atrasados: atrasadosCount,
      proximos: proximosCount,
      itens: alertsList.slice(0, 4).map((i) => ({
        tipo: i.tipo,
        status: i.status,
        titulo: i.titulo,
        detalhe: i.detalhe,
      })),
    },
  })
})
