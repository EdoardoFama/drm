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
    personalizada: Boolean(p.usuario_dono),
  }
}

pecasRoutes.get('/categorias', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, nome FROM categoria_peca ORDER BY nome ASC`
  ).all<{ id: number; nome: string }>()
  return c.json(results)
})

pecasRoutes.get('/', async (c) => {
  const username = c.get('username')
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
         AND (p.usuario_dono IS NULL OR LOWER(p.usuario_dono) = LOWER(?))
       ORDER BY p.nome ASC`
    )
      .bind(tipo, username)
      .all<PecaJoinedRow>()
    return c.json(results.map(toPecaDto))
  }

  const { results } = await c.env.DB.prepare(
    `SELECT p.*, cp.nome AS categoria_nome
     FROM peca p
     JOIN categoria_peca cp ON cp.id = p.categoria_id
     WHERE UPPER(COALESCE(p.tipo_veiculo, 'CARRO')) IN (?, 'TODOS')
       AND (p.usuario_dono IS NULL OR LOWER(p.usuario_dono) = LOWER(?))
       AND (LOWER(p.nome) LIKE ? OR LOWER(cp.nome) LIKE ?)
     ORDER BY p.nome ASC`
  )
    .bind(tipo, username, `%${q.toLowerCase()}%`, `%${q.toLowerCase()}%`)
    .all<PecaJoinedRow>()

  return c.json(results.map(toPecaDto))
})

pecasRoutes.post('/', async (c) => {
  const username = c.get('username')
  const carro = await getCurrentCarro(c)
  const req = await c.req.json<{
    nome: string
    categoriaId: number
    codigoOem?: string | null
    fabricante?: string | null
    intervaloKm?: number | null
    intervaloMeses?: number | null
    observacoes?: string | null
    tipoVeiculo?: string
  }>()

  const nome = (req.nome || '').trim()
  if (!nome || !req.categoriaId) {
    return c.json({ error: 'Informe o nome e a categoria da peça.' }, 400)
  }

  const tipo =
    req.tipoVeiculo && req.tipoVeiculo.trim() !== ''
      ? req.tipoVeiculo.toUpperCase()
      : (carro.tipo_veiculo || 'CARRO').toUpperCase()

  const res = await c.env.DB.prepare(
    `INSERT INTO peca
       (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo, usuario_dono)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      nome,
      req.categoriaId,
      req.codigoOem?.trim() || null,
      req.fabricante?.trim() || null,
      req.intervaloKm ?? null,
      req.intervaloMeses ?? null,
      req.observacoes?.trim() || null,
      tipo,
      username
    )
    .run()

  const created = await c.env.DB.prepare(
    `SELECT p.*, cp.nome AS categoria_nome
     FROM peca p
     JOIN categoria_peca cp ON cp.id = p.categoria_id
     WHERE p.id = ?`
  )
    .bind(res.meta.last_row_id)
    .first<PecaJoinedRow>()

  return c.json(toPecaDto(created!), 201)
})

pecasRoutes.put('/:id', async (c) => {
  const username = c.get('username')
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
      usuario_dono: string | null
    }>()

  if (!existing) return c.json({ error: 'Peça não encontrada' }, 404)
  if (existing.usuario_dono && existing.usuario_dono.toLowerCase() !== username.toLowerCase()) {
    return c.json({ error: 'Acesso negado a esta peça personalizada.' }, 403)
  }

  const req = await c.req.json<{
    nome?: string
    codigoOem?: string | null
    fabricante?: string | null
    intervaloKm?: number | null
    intervaloMeses?: number | null
    observacoes?: string | null
    tipoVeiculo?: string
  }>()

  const nome = req.nome !== undefined ? req.nome.trim() : existing.nome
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

pecasRoutes.delete('/:id', async (c) => {
  const username = c.get('username')
  const id = Number(c.req.param('id'))
  const existing = await c.env.DB.prepare(
    `SELECT id, usuario_dono FROM peca WHERE id = ?`
  )
    .bind(id)
    .first<{ id: number; usuario_dono: string | null }>()

  if (!existing) return c.json({ error: 'Peça não encontrada.' }, 404)
  if (!existing.usuario_dono || existing.usuario_dono.toLowerCase() !== username.toLowerCase()) {
    return c.json({ error: 'Apenas peças personalizadas criadas por você podem ser excluídas.' }, 403)
  }

  const emUso = await c.env.DB.prepare(`SELECT id FROM troca WHERE peca_id = ? LIMIT 1`)
    .bind(id)
    .first<{ id: number }>()
  if (emUso) {
    return c.json(
      { error: 'Esta peça já possui compras ou serviços registrados e não pode ser apagada.' },
      409
    )
  }

  await c.env.DB.prepare(`DELETE FROM problema_peca_suspeita WHERE peca_id = ?`).bind(id).run()
  await c.env.DB.prepare(`DELETE FROM peca WHERE id = ?`).bind(id).run()
  return c.body(null, 204)
})

pecasRoutes.get('/:id', async (c) => {
  const username = c.get('username')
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
  if (peca.usuario_dono && peca.usuario_dono.toLowerCase() !== username.toLowerCase()) {
    return c.json({ error: 'Peça não encontrada' }, 404)
  }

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
