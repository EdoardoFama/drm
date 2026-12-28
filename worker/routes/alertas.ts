import { Hono } from 'hono'
import { getCurrentCarro, getUltimaTrocaPorPeca } from '../context'
import {
  addMonthsISO,
  daysBetween,
  todayISO,
  type AppEnv,
  type PecaJoinedRow,
  type TrocaJoinedRow,
} from '../types'

export const alertasRoutes = new Hono<AppEnv>()

alertasRoutes.get('/manutencao', async (c) => {
  const carro = await getCurrentCarro(c)
  const kmAtual = carro.km_atual
  const tipoVeiculo = (carro.tipo_veiculo || 'CARRO').toUpperCase()
  const hoje = todayISO()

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

  const alertas = []

  for (const peca of pecas) {
    const intervaloKm = peca.intervalo_km
    const intervaloMeses = peca.intervalo_meses
    if (intervaloKm == null && intervaloMeses == null) continue

    const ultima = ultimaPorPeca.get(peca.id)
    const ultimaData = ultima ? ultima.data_troca : null
    const ultimoKm = ultima ? ultima.km : null

    let proximaPorData: string | null = null
    let diasParaProximo: number | null = null
    if (intervaloMeses != null && ultimaData != null) {
      proximaPorData = addMonthsISO(ultimaData, intervaloMeses)
      diasParaProximo = daysBetween(hoje, proximaPorData)
    }

    let proximoPorKm: number | null = null
    let kmParaProximo: number | null = null
    if (intervaloKm != null && ultimoKm != null && kmAtual != null) {
      proximoPorKm = ultimoKm + intervaloKm
      kmParaProximo = proximoPorKm - kmAtual
    }

    let status: 'ATRASADO' | 'PROXIMO' | 'OK' | 'SEM_REGISTRO' = 'OK'
    const atrasado =
      (diasParaProximo != null && diasParaProximo < 0) ||
      (kmParaProximo != null && kmParaProximo < 0)
    const proximo =
      !atrasado &&
      ((diasParaProximo != null && diasParaProximo <= 30) ||
        (kmParaProximo != null && kmParaProximo <= 1000))

    if (atrasado) status = 'ATRASADO'
    else if (proximo) status = 'PROXIMO'
    if (!ultima) status = 'SEM_REGISTRO'

    alertas.push({
      pecaId: peca.id,
      pecaNome: peca.nome,
      categoriaNome: peca.categoria_nome,
      intervaloKm,
      intervaloMeses,
      ultimaTroca: ultimaData,
      ultimoKm,
      proximaPorData,
      proximoPorKm,
      diasParaProximo,
      kmParaProximo,
      status,
    })
  }

  const ordem: Record<string, number> = {
    ATRASADO: 0,
    PROXIMO: 1,
    SEM_REGISTRO: 2,
    OK: 3,
  }
  alertas.sort((a, b) => (ordem[a.status] ?? 99) - (ordem[b.status] ?? 99))

  return c.json(alertas)
})

alertasRoutes.get('/garantia', async (c) => {
  const carro = await getCurrentCarro(c)
  const hoje = todayISO()

  const { results: servicos } = await c.env.DB.prepare(
    `SELECT t.*, p.nome AS peca_nome, cp.nome AS categoria_nome
     FROM troca t
     JOIN peca p ON p.id = t.peca_id
     JOIN categoria_peca cp ON cp.id = p.categoria_id
     WHERE t.carro_id = ?
       AND t.tipo = 'SERVICO'
       AND t.garantia_meses IS NOT NULL
       AND t.garantia_meses > 0
     ORDER BY t.data_troca DESC`
  )
    .bind(carro.id)
    .all<TrocaJoinedRow>()

  const ativas = []
  for (const t of servicos) {
    const validaAte = addMonthsISO(t.data_troca, t.garantia_meses!)
    if (validaAte < hoje) continue
    const diasRestantes = daysBetween(hoje, validaAte)
    ativas.push({
      trocaId: t.id,
      pecaNome: t.peca_nome,
      categoriaNome: t.categoria_nome,
      dataTroca: t.data_troca,
      garantiaMeses: t.garantia_meses,
      validaAte,
      diasRestantes,
      valor: t.valor,
      maoDeObra: t.mao_de_obra ?? 0,
      fornecedor: t.fornecedor,
    })
  }

  ativas.sort((a, b) => a.diasRestantes - b.diasRestantes)
  return c.json(ativas)
})
