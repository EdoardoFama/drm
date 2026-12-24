import { Hono } from 'hono'
import { getCurrentCarro } from '../context'
import { daysBetween, todayISO, type AppEnv, type LeituraKmRow } from '../types'

export const hodometroRoutes = new Hono<AppEnv>()

function toLeituraDto(l: LeituraKmRow) {
  return {
    id: l.id,
    data: l.data,
    km: l.km,
    observacoes: l.observacoes,
  }
}

hodometroRoutes.get('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const { results } = await c.env.DB.prepare(
    `SELECT id, carro_id, data, km, observacoes
     FROM leitura_km
     WHERE carro_id = ?
     ORDER BY data DESC, id DESC`
  )
    .bind(carro.id)
    .all<LeituraKmRow>()

  const leituras = results.map(toLeituraDto)
  let kmMes: number | null = null
  let totalRodado: number | null = null
  let meses: number | null = null

  if (leituras.length >= 2) {
    const maisRecente = leituras[0]
    const maisAntiga = leituras[leituras.length - 1]
    const dias = daysBetween(maisAntiga.data, maisRecente.data)
    if (dias > 0) {
      const diff = maisRecente.km - maisAntiga.km
      kmMes = (diff / dias) * 30.0
      totalRodado = diff
      meses = Math.round(dias / 30.0)
    }
  }

  return c.json({
    leituras,
    kmAtualCarro: carro.km_atual,
    kmPorMesMedio: kmMes,
    totalRodadoUltimosMeses: totalRodado,
    mesesConsiderados: meses,
  })
})

hodometroRoutes.post('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const req = await c.req.json<{
    data?: string
    km: number
    observacoes?: string | null
  }>()

  const data = req.data || todayISO()
  const res = await c.env.DB.prepare(
    `INSERT INTO leitura_km (carro_id, data, km, observacoes) VALUES (?, ?, ?, ?)`
  )
    .bind(carro.id, data, req.km, req.observacoes ?? null)
    .run()

  if (carro.km_atual == null || req.km > carro.km_atual) {
    await c.env.DB.prepare(`UPDATE carro SET km_atual = ? WHERE id = ?`)
      .bind(req.km, carro.id)
      .run()
  }

  const created = await c.env.DB.prepare(`SELECT * FROM leitura_km WHERE id = ?`)
    .bind(res.meta.last_row_id)
    .first<LeituraKmRow>()

  return c.json(toLeituraDto(created!))
})

hodometroRoutes.put('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const existing = await c.env.DB.prepare(`SELECT * FROM leitura_km WHERE id = ?`)
    .bind(id)
    .first<LeituraKmRow>()

  if (!existing) return c.json({ error: 'Leitura não encontrada' }, 404)
  if (existing.carro_id !== carro.id) return c.json({ error: 'Acesso negado ao recurso' }, 403)

  const req = await c.req.json<{
    data?: string
    km?: number
    observacoes?: string | null
  }>()

  const data = req.data ?? existing.data
  const km = req.km ?? existing.km
  const observacoes = req.observacoes !== undefined ? req.observacoes : existing.observacoes

  await c.env.DB.prepare(
    `UPDATE leitura_km SET data = ?, km = ?, observacoes = ? WHERE id = ?`
  )
    .bind(data, km, observacoes, id)
    .run()

  const updated = await c.env.DB.prepare(`SELECT * FROM leitura_km WHERE id = ?`)
    .bind(id)
    .first<LeituraKmRow>()

  return c.json(toLeituraDto(updated!))
})

hodometroRoutes.delete('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const existing = await c.env.DB.prepare(`SELECT carro_id FROM leitura_km WHERE id = ?`)
    .bind(id)
    .first<{ carro_id: number }>()

  if (!existing) return c.json({ error: 'Leitura não encontrada' }, 404)
  if (existing.carro_id !== carro.id) return c.json({ error: 'Acesso negado ao recurso' }, 403)

  await c.env.DB.prepare(`DELETE FROM leitura_km WHERE id = ?`).bind(id).run()
  return c.body(null, 204)
})
