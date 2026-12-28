import { Hono } from 'hono'
import { getCurrentCarro, getUltimaTrocaPorPeca } from '../context'
import { recalcularKmAbsoluto } from './combustivel'
import {
  addMonthsISO,
  daysBetween,
  round2,
  round3,
  todayISO,
  type AbastecimentoRow,
  type AppEnv,
  type LeituraKmRow,
  type PecaJoinedRow,
  type TrocaJoinedRow,
} from '../types'

export const projecaoRoutes = new Hono<AppEnv>()

projecaoRoutes.get('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const mesesParam = Number(c.req.query('mesesHistorico'))
  const N = Number.isFinite(mesesParam) && mesesParam > 0 ? mesesParam : 12

  const hoje = todayISO()
  const inicioHistorico = addMonthsISO(hoje, -N)

  // Ritmo de uso (km/mês) derivado das leituras
  const { results: leituras } = await c.env.DB.prepare(
    `SELECT * FROM leitura_km WHERE carro_id = ? ORDER BY data DESC, id DESC`
  )
    .bind(carro.id)
    .all<LeituraKmRow>()

  let ritmoKmPorMes: number | null = null
  if (leituras.length >= 2) {
    const recente = leituras[0]
    const antiga = leituras[leituras.length - 1]
    const dias = daysBetween(antiga.data, recente.data)
    if (dias > 0) {
      const diff = recente.km - antiga.km
      ritmoKmPorMes = (diff / dias) * 30.0
    }
  }

  // Consumo médio (entre tanques cheios) + valor médio do litro
  const { results: rawAbasts } = await c.env.DB.prepare(
    `SELECT * FROM abastecimento WHERE carro_id = ? ORDER BY data ASC, id ASC`
  )
    .bind(carro.id)
    .all<AbastecimentoRow>()

  const abasts = recalcularKmAbsoluto(rawAbasts)

  let anteriorCheio: (typeof abasts)[number] | null = null
  let somaKmL = 0
  let nCheios = 0
  let totalValorAbast = 0
  let totalLitrosAbast = 0

  for (const a of abasts) {
    if (a.valor_total != null) totalValorAbast += a.valor_total
    if (a.litros != null) totalLitrosAbast += a.litros

    const isCheio = Boolean(a.tanque_cheio)
    if (
      isCheio &&
      anteriorCheio != null &&
      a.kmCalculado != null &&
      anteriorCheio.kmCalculado != null &&
      a.kmCalculado > anteriorCheio.kmCalculado &&
      a.litros != null &&
      a.litros > 0
    ) {
      const diff = a.kmCalculado - anteriorCheio.kmCalculado
      somaKmL += round2(diff / a.litros)
      nCheios++
    }
    if (isCheio) anteriorCheio = a
  }

  const consumoMedio = nCheios > 0 ? round2(somaKmL / nCheios) : 0
  const valorLitroMedio =
    totalLitrosAbast > 0 ? round3(totalValorAbast / totalLitrosAbast) : 0

  // Média mensal histórica de trocas (compras + serviços)
  const histRow = await c.env.DB.prepare(
    `SELECT COALESCE(SUM(valor), 0) + COALESCE(SUM(mao_de_obra), 0) AS total
     FROM troca
     WHERE carro_id = ? AND data_troca BETWEEN ? AND ?`
  )
    .bind(carro.id, inicioHistorico, hoje)
    .first<{ total: number }>()

  const totalHistorico = histRow?.total ?? 0
  const mediaMensal = round2(totalHistorico / N)
  const kmAtual = carro.km_atual
  const tipoVeiculo = (carro.tipo_veiculo || 'CARRO').toUpperCase()

  const ultimaPorPeca = await getUltimaTrocaPorPeca(c.env.DB, carro.id)

  const { results: pecas } = await c.env.DB.prepare(
    `SELECT p.*, cp.nome AS categoria_nome
     FROM peca p
     JOIN categoria_peca cp ON cp.id = p.categoria_id
     WHERE UPPER(COALESCE(p.tipo_veiculo, 'CARRO')) IN (?, 'TODOS')
       AND (p.usuario_dono IS NULL OR LOWER(p.usuario_dono) = LOWER(?))
     ORDER BY p.nome ASC`
  )
    .bind(tipoVeiculo, carro.usuario)
    .all<PecaJoinedRow>()

  const periodos = [3, 6, 12].map((meses) =>
    calcularPeriodo(
      meses,
      ritmoKmPorMes,
      consumoMedio,
      valorLitroMedio,
      mediaMensal,
      kmAtual,
      ultimaPorPeca,
      hoje,
      pecas
    )
  )

  return c.json({
    ritmoKmPorMes,
    consumoMedio,
    valorLitroMedio,
    mediaMensalHistorica: mediaMensal,
    mesesHistorico: N,
    kmAtualCarro: kmAtual,
    periodos,
  })
})

function calcularPeriodo(
  meses: number,
  ritmoKmPorMes: number | null,
  consumoMedio: number,
  valorLitroMedio: number,
  mediaMensal: number,
  kmAtual: number | null,
  ultimaPorPeca: Map<number, TrocaJoinedRow>,
  hoje: string,
  pecas: PecaJoinedRow[]
) {
  let combustivel = 0
  let kmPrevistos: number | null = null

  if (ritmoKmPorMes != null && consumoMedio > 0 && valorLitroMedio > 0) {
    kmPrevistos = Math.round(ritmoKmPorMes * meses)
    const litros = kmPrevistos / consumoMedio
    combustivel = round2(litros * valorLitroMedio)
  }

  const limiteData = addMonthsISO(hoje, meses)
  const kmLimite = kmAtual != null && kmPrevistos != null ? kmAtual + kmPrevistos : null

  const manutencoes: Array<{
    pecaId: number
    pecaNome: string
    categoriaNome: string
    previsaoData: string | null
    previsaoKm: number | null
    motivo: string
    custoEstimado: number
    fonteCusto: string
  }> = []

  for (const peca of pecas) {
    const intervaloKm = peca.intervalo_km
    const intervaloMeses = peca.intervalo_meses
    if (intervaloKm == null && intervaloMeses == null) continue

    const ultima = ultimaPorPeca.get(peca.id)
    if (!ultima) continue

    const proxData =
      intervaloMeses != null ? addMonthsISO(ultima.data_troca, intervaloMeses) : null
    const proxKm =
      intervaloKm != null && ultima.km != null ? ultima.km + intervaloKm : null

    const dentroData = proxData != null && proxData <= limiteData
    const dentroKm = proxKm != null && kmLimite != null && proxKm <= kmLimite
    if (!dentroData && !dentroKm) continue

    const custo = round2((ultima.valor ?? 0) + (ultima.mao_de_obra ?? 0))
    const fonte = custo > 0 ? 'Último valor pago' : 'Sem histórico de custo'
    const motivo =
      dentroData && dentroKm ? 'Por data e km' : dentroData ? 'Por data' : 'Por km'

    manutencoes.push({
      pecaId: peca.id,
      pecaNome: peca.nome,
      categoriaNome: peca.categoria_nome,
      previsaoData: proxData,
      previsaoKm: proxKm,
      motivo,
      custoEstimado: custo,
      fonteCusto: fonte,
    })
  }

  manutencoes.sort((a, b) => {
    if (!a.previsaoData) return 1
    if (!b.previsaoData) return -1
    return a.previsaoData.localeCompare(b.previsaoData)
  })

  const totalManutencoes = round2(
    manutencoes.reduce((acc, m) => acc + m.custoEstimado, 0)
  )
  const baseline = round2(mediaMensal * meses)
  const totalEstimado = round2(combustivel + totalManutencoes)

  return {
    meses,
    combustivelPrevisto: combustivel,
    kmPrevistos,
    manutencoesPrevistas: totalManutencoes,
    baselineHistorica: baseline,
    totalEstimado,
    manutencoes,
  }
}
