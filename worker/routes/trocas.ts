import { Hono } from 'hono'
import { getCurrentCarro } from '../context'
import { deleteBinaryFile } from '../storage'
import { todayISO, type AppEnv, type TrocaJoinedRow } from '../types'

export const trocasRoutes = new Hono<AppEnv>()

function toTrocaDto(t: TrocaJoinedRow) {
  return {
    id: t.id,
    tipo: t.tipo,
    pecaId: t.peca_id,
    pecaNome: t.peca_nome,
    categoriaNome: t.categoria_nome,
    dataTroca: t.data_troca,
    km: t.km,
    valor: t.valor,
    maoDeObra: t.mao_de_obra ?? 0,
    fornecedor: t.fornecedor,
    garantiaMeses: t.garantia_meses,
    observacoes: t.observacoes,
  }
}

trocasRoutes.get('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const tipo = c.req.query('tipo')

  if (tipo) {
    const { results } = await c.env.DB.prepare(
      `SELECT t.*, p.nome AS peca_nome, cp.nome AS categoria_nome
       FROM troca t
       JOIN peca p ON p.id = t.peca_id
       JOIN categoria_peca cp ON cp.id = p.categoria_id
       WHERE t.carro_id = ? AND t.tipo = ?
       ORDER BY t.data_troca DESC, t.id DESC`
    )
      .bind(carro.id, tipo)
      .all<TrocaJoinedRow>()
    return c.json(results.map(toTrocaDto))
  }

  const { results } = await c.env.DB.prepare(
    `SELECT t.*, p.nome AS peca_nome, cp.nome AS categoria_nome
     FROM troca t
     JOIN peca p ON p.id = t.peca_id
     JOIN categoria_peca cp ON cp.id = p.categoria_id
     WHERE t.carro_id = ?
     ORDER BY t.data_troca DESC, t.id DESC`
  )
    .bind(carro.id)
    .all<TrocaJoinedRow>()

  return c.json(results.map(toTrocaDto))
})

trocasRoutes.post('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const req = await c.req.json<{
    tipo?: string
    pecaId: number
    dataTroca?: string
    km?: number | null
    valor?: number
    maoDeObra?: number
    fornecedor?: string | null
    garantiaMeses?: number | null
    observacoes?: string | null
  }>()

  const tipo = req.tipo || 'SERVICO'
  const dataTroca = req.dataTroca || todayISO()
  const km = req.km ?? null
  const valor = req.valor ?? 0
  const maoDeObra = req.maoDeObra ?? 0
  const fornecedor = req.fornecedor ?? null
  const garantiaMeses = req.garantiaMeses ?? null
  const observacoes = req.observacoes ?? null

  const res = await c.env.DB.prepare(
    `INSERT INTO troca (carro_id, peca_id, tipo, data_troca, km, valor, mao_de_obra, fornecedor, garantia_meses, observacoes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(carro.id, req.pecaId, tipo, dataTroca, km, valor, maoDeObra, fornecedor, garantiaMeses, observacoes)
    .run()

  if (km != null && (carro.km_atual == null || km > carro.km_atual)) {
    await c.env.DB.prepare(`UPDATE carro SET km_atual = ? WHERE id = ?`)
      .bind(km, carro.id)
      .run()
  }

  const created = await c.env.DB.prepare(
    `SELECT t.*, p.nome AS peca_nome, cp.nome AS categoria_nome
     FROM troca t
     JOIN peca p ON p.id = t.peca_id
     JOIN categoria_peca cp ON cp.id = p.categoria_id
     WHERE t.id = ?`
  )
    .bind(res.meta.last_row_id)
    .first<TrocaJoinedRow>()

  return c.json(toTrocaDto(created!))
})

trocasRoutes.put('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const existing = await c.env.DB.prepare(`SELECT * FROM troca WHERE id = ?`)
    .bind(id)
    .first<TrocaJoinedRow>()

  if (!existing) return c.json({ error: 'Registro não encontrado' }, 404)
  if (existing.carro_id !== carro.id) return c.json({ error: 'Acesso negado ao recurso' }, 403)

  const req = await c.req.json<{
    tipo?: string
    pecaId?: number
    dataTroca?: string
    km?: number | null
    valor?: number
    maoDeObra?: number
    fornecedor?: string | null
    garantiaMeses?: number | null
    observacoes?: string | null
  }>()

  const pecaId = req.pecaId ?? existing.peca_id
  const tipo = req.tipo ?? existing.tipo
  const dataTroca = req.dataTroca ?? existing.data_troca
  const km = req.km !== undefined ? req.km : existing.km
  const valor = req.valor !== undefined ? req.valor : existing.valor
  const maoDeObra = req.maoDeObra !== undefined ? req.maoDeObra : existing.mao_de_obra
  const fornecedor = req.fornecedor !== undefined ? req.fornecedor : existing.fornecedor
  const garantiaMeses =
    req.garantiaMeses !== undefined ? req.garantiaMeses : existing.garantia_meses
  const observacoes = req.observacoes !== undefined ? req.observacoes : existing.observacoes

  await c.env.DB.prepare(
    `UPDATE troca
     SET peca_id = ?, tipo = ?, data_troca = ?, km = ?, valor = ?, mao_de_obra = ?, fornecedor = ?, garantia_meses = ?, observacoes = ?
     WHERE id = ?`
  )
    .bind(pecaId, tipo, dataTroca, km, valor, maoDeObra, fornecedor, garantiaMeses, observacoes, id)
    .run()

  const updated = await c.env.DB.prepare(
    `SELECT t.*, p.nome AS peca_nome, cp.nome AS categoria_nome
     FROM troca t
     JOIN peca p ON p.id = t.peca_id
     JOIN categoria_peca cp ON cp.id = p.categoria_id
     WHERE t.id = ?`
  )
    .bind(id)
    .first<TrocaJoinedRow>()

  return c.json(toTrocaDto(updated!))
})

trocasRoutes.delete('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const existing = await c.env.DB.prepare(`SELECT carro_id FROM troca WHERE id = ?`)
    .bind(id)
    .first<{ carro_id: number }>()

  if (!existing) return c.json({ error: 'Registro não encontrado' }, 404)
  if (existing.carro_id !== carro.id) return c.json({ error: 'Acesso negado ao recurso' }, 403)

  // Limpa arquivos de anexos associados no storage
  const { results: anexos } = await c.env.DB.prepare(
    `SELECT caminho FROM anexo WHERE troca_id = ?`
  )
    .bind(id)
    .all<{ caminho: string }>()

  for (const a of anexos) {
    await deleteBinaryFile(c.env, a.caminho)
  }

  await c.env.DB.prepare(`DELETE FROM anexo WHERE troca_id = ?`).bind(id).run()
  await c.env.DB.prepare(`UPDATE problema SET troca_id_resolveu = NULL WHERE troca_id_resolveu = ?`)
    .bind(id)
    .run()
  await c.env.DB.prepare(`DELETE FROM troca WHERE id = ?`).bind(id).run()

  return c.body(null, 204)
})
