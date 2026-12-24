import { Hono } from 'hono'
import { getCurrentCarro } from '../context'
import type { AppEnv, PecaJoinedRow } from '../types'

export const pecasRoutes = new Hono<AppEnv>()

function toPecaDto(p: PecaJoinedRow) {
  return {
    id: p.id,
    nome: p.nome,
    categoria: {
      id: p.categoria_id,
      nome: p.categoria_nome,
    },
    codigoOem: p.codigo_oem,
    fabricante: p.fabricante,
    intervaloKm: p.intervalo_km,
    intervaloMeses: p.intervalo_meses,
    observacoes: p.observacoes,
    tipoVeiculo: p.tipo_veiculo || 'CARRO',
  }
}

pecasRoutes.get('/categorias', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, nome FROM categoria_peca ORDER BY nome ASC`
  ).all<{ id: number; nome: string }>()
  return c.json(results)
})

pecasRoutes.get('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const q = c.req.query('q')?.trim()
  const tipoParam = c.req.query('tipoVeiculo')?.trim()

  const tipo =
    tipoParam && tipoParam !== ''
      ? tipoParam.toUpperCase()
      : (carro.tipo_veiculo || 'CARRO').toUpperCase()

  if (!q) {
    const { results } = await c.env.DB.prepare(
      `SELECT p.*, cp.nome AS categoria_nome
       FROM peca p
       JOIN categoria_peca cp ON cp.id = p.categoria_id
       WHERE UPPER(COALESCE(p.tipo_veiculo, 'CARRO')) IN (?, 'TODOS')
       ORDER BY p.nome ASC`
    )
      .bind(tipo)
      .all<PecaJoinedRow>()
    return c.json(results.map(toPecaDto))
  }

  const { results } = await c.env.DB.prepare(
    `SELECT p.*, cp.nome AS categoria_nome
     FROM peca p
     JOIN categoria_peca cp ON cp.id = p.categoria_id
     WHERE UPPER(COALESCE(p.tipo_veiculo, 'CARRO')) IN (?, 'TODOS')
       AND LOWER(p.nome) LIKE ?
     ORDER BY p.nome ASC`
  )
    .bind(tipo, `%${q.toLowerCase()}%`)
    .all<PecaJoinedRow>()

  return c.json(results.map(toPecaDto))
})

pecasRoutes.post('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const req = await c.req.json<{
    nome: string
    categoriaId: number
    tipoVeiculo?: string
  }>()

  const tipo =
    req.tipoVeiculo && req.tipoVeiculo.trim() !== ''
      ? req.tipoVeiculo.toUpperCase()
      : (carro.tipo_veiculo || 'CARRO').toUpperCase()

  const res = await c.env.DB.prepare(
    `INSERT INTO peca (nome, categoria_id, tipo_veiculo) VALUES (?, ?, ?)`
  )
    .bind(req.nome.trim(), req.categoriaId, tipo)
    .run()

  const created = await c.env.DB.prepare(
    `SELECT p.*, cp.nome AS categoria_nome
     FROM peca p
     JOIN categoria_peca cp ON cp.id = p.categoria_id
     WHERE p.id = ?`
  )
    .bind(res.meta.last_row_id)
    .first<PecaJoinedRow>()

  return c.json(toPecaDto(created!))
})

pecasRoutes.put('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const existing = await c.env.DB.prepare(`SELECT * FROM peca WHERE id = ?`)
    .bind(id)
    .first<{
      id: number
      nome: string
      codigo_oem: string | null
      fabricante: string | null
      intervalo_km: number | null
      intervalo_meses: number | null
      observacoes: string | null
      tipo_veiculo: string | null
    }>()

  if (!existing) return c.json({ error: 'Peça não encontrada' }, 404)

  const req = await c.req.json<{
    nome?: string
    codigoOem?: string | null
    fabricante?: string | null
    intervaloKm?: number | null
    intervaloMeses?: number | null
    observacoes?: string | null
    tipoVeiculo?: string
  }>()

  const nome = req.nome !== undefined ? req.nome : existing.nome
  const codigoOem = req.codigoOem !== undefined ? req.codigoOem : existing.codigo_oem
  const fabricante = req.fabricante !== undefined ? req.fabricante : existing.fabricante
  const intervaloKm = req.intervaloKm !== undefined ? req.intervaloKm : existing.intervalo_km
  const intervaloMeses =
    req.intervaloMeses !== undefined ? req.intervaloMeses : existing.intervalo_meses
  const observacoes = req.observacoes !== undefined ? req.observacoes : existing.observacoes
  const tipoVeiculo =
    req.tipoVeiculo && req.tipoVeiculo.trim() !== ''
      ? req.tipoVeiculo.toUpperCase()
      : existing.tipo_veiculo || 'CARRO'

  await c.env.DB.prepare(
    `UPDATE peca
     SET nome = ?, codigo_oem = ?, fabricante = ?, intervalo_km = ?, intervalo_meses = ?, observacoes = ?, tipo_veiculo = ?
     WHERE id = ?`
  )
    .bind(nome, codigoOem, fabricante, intervaloKm, intervaloMeses, observacoes, tipoVeiculo, id)
    .run()

  const updated = await c.env.DB.prepare(
    `SELECT p.*, cp.nome AS categoria_nome
     FROM peca p
     JOIN categoria_peca cp ON cp.id = p.categoria_id
     WHERE p.id = ?`
  )
    .bind(id)
    .first<PecaJoinedRow>()

  return c.json(toPecaDto(updated!))
})

pecasRoutes.get('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const peca = await c.env.DB.prepare(
    `SELECT p.*, cp.nome AS categoria_nome
     FROM peca p
     JOIN categoria_peca cp ON cp.id = p.categoria_id
     WHERE p.id = ?`
  )
    .bind(id)
    .first<PecaJoinedRow>()

  if (!peca) return c.json({ error: 'Peça não encontrada' }, 404)

  const { results } = await c.env.DB.prepare(
    `SELECT id, data_troca, km, valor, mao_de_obra, fornecedor, garantia_meses, observacoes
     FROM troca
     WHERE carro_id = ? AND peca_id = ?
     ORDER BY data_troca DESC, id DESC`
  )
    .bind(carro.id, id)
    .all<{
      id: number
      data_troca: string
      km: number | null
      valor: number
      mao_de_obra: number | null
      fornecedor: string | null
      garantia_meses: number | null
      observacoes: string | null
    }>()

  const historico = results.map((t) => ({
    id: t.id,
    dataTroca: t.data_troca,
    km: t.km,
    valor: t.valor,
    maoDeObra: t.mao_de_obra,
    fornecedor: t.fornecedor,
    garantiaMeses: t.garantia_meses,
    observacoes: t.observacoes,
  }))

  return c.json({
    peca: toPecaDto(peca),
    historico,
  })
})
