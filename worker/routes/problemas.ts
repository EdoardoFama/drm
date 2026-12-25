import { Hono } from 'hono'
import { getCurrentCarro } from '../context'
import { todayISO, type AppEnv } from '../types'

export const problemasRoutes = new Hono<AppEnv>()

interface ProblemaRow {
  id: number
  carro_id: number
  titulo: string
  sintoma: string
  data_inicio: string
  data_resolucao: string | null
  troca_id_resolveu: number | null
  troca_peca_nome: string | null
  troca_data: string | null
  observacoes: string | null
}

async function buildProblemaDto(db: D1Database, p: ProblemaRow) {
  const { results: suspeitas } = await db
    .prepare(
      `SELECT p.id, p.nome, cp.nome AS categoria_nome
       FROM problema_peca_suspeita pps
       JOIN peca p ON p.id = pps.peca_id
       JOIN categoria_peca cp ON cp.id = p.categoria_id
       WHERE pps.problema_id = ?
       ORDER BY p.nome ASC`
    )
    .bind(p.id)
    .all<{ id: number; nome: string; categoria_nome: string }>()

  const status = p.data_resolucao != null ? 'RESOLVIDO' : 'ABERTO'
  const trocaDescricao =
    p.troca_id_resolveu && p.troca_peca_nome
      ? `${p.troca_peca_nome} — ${p.troca_data}`
      : null

  return {
    id: p.id,
    titulo: p.titulo,
    sintoma: p.sintoma,
    dataInicio: p.data_inicio,
    dataResolucao: p.data_resolucao,
    status,
    trocaIdResolveu: p.troca_id_resolveu,
    trocaDescricao,
    pecasSuspeitas: suspeitas.map((s) => ({
      id: s.id,
      nome: s.nome,
      categoriaNome: s.categoria_nome,
    })),
    observacoes: p.observacoes,
  }
}

async function fetchProblemaById(db: D1Database, id: number): Promise<ProblemaRow | null> {
  return db
    .prepare(
      `SELECT pr.*, p.nome AS troca_peca_nome, t.data_troca AS troca_data
       FROM problema pr
       LEFT JOIN troca t ON t.id = pr.troca_id_resolveu
       LEFT JOIN peca p ON p.id = t.peca_id
       WHERE pr.id = ?`
    )
    .bind(id)
    .first<ProblemaRow>()
}

problemasRoutes.get('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const statusFilter = c.req.query('status')

  const { results } = await c.env.DB.prepare(
    `SELECT pr.*, p.nome AS troca_peca_nome, t.data_troca AS troca_data
     FROM problema pr
     LEFT JOIN troca t ON t.id = pr.troca_id_resolveu
     LEFT JOIN peca p ON p.id = t.peca_id
     WHERE pr.carro_id = ?
     ORDER BY pr.data_inicio DESC, pr.id DESC`
  )
    .bind(carro.id)
    .all<ProblemaRow>()

  const filtered = results.filter((p) => {
    if (statusFilter === 'ABERTO') return p.data_resolucao == null
    if (statusFilter === 'RESOLVIDO') return p.data_resolucao != null
    return true
  })

  const dtos = await Promise.all(filtered.map((p) => buildProblemaDto(c.env.DB, p)))
  return c.json(dtos)
})

problemasRoutes.post('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const req = await c.req.json<{
    titulo: string
    sintoma: string
    dataInicio?: string
    dataResolucao?: string | null
    trocaIdResolveu?: number | null
    pecaSuspeitaIds?: number[]
    observacoes?: string | null
  }>()

  if (!req.titulo || !req.titulo.trim()) {
    return c.json({ error: 'Título do problema é obrigatório' }, 400)
  }

  let trocaIdResolveu: number | null = null
  if (req.trocaIdResolveu != null) {
    const troca = await c.env.DB.prepare(`SELECT id, carro_id FROM troca WHERE id = ?`)
      .bind(req.trocaIdResolveu)
      .first<{ id: number; carro_id: number }>()
    if (!troca || troca.carro_id !== carro.id) {
      return c.json({ error: 'Troca informada não pertence ao veículo atual' }, 403)
    }
    trocaIdResolveu = troca.id
  }

  const dataInicio = req.dataInicio || todayISO()
  const res = await c.env.DB.prepare(
    `INSERT INTO problema (carro_id, titulo, sintoma, data_inicio, data_resolucao, troca_id_resolveu, observacoes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      carro.id,
      req.titulo.trim(),
      req.sintoma || '',
      dataInicio,
      req.dataResolucao ?? null,
      trocaIdResolveu,
      req.observacoes ?? null
    )
    .run()

  const newId = Number(res.meta.last_row_id)

  if (Array.isArray(req.pecaSuspeitaIds) && req.pecaSuspeitaIds.length > 0) {
    for (const pecaId of req.pecaSuspeitaIds) {
      await c.env.DB.prepare(
        `INSERT OR IGNORE INTO problema_peca_suspeita (problema_id, peca_id) VALUES (?, ?)`
      )
        .bind(newId, pecaId)
        .run()
    }
  }

  const created = await fetchProblemaById(c.env.DB, newId)
  return c.json(await buildProblemaDto(c.env.DB, created!))
})

problemasRoutes.put('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const existing = await fetchProblemaById(c.env.DB, id)
  if (!existing) return c.json({ error: 'Problema não encontrado' }, 404)
  if (existing.carro_id !== carro.id) return c.json({ error: 'Acesso negado ao recurso' }, 403)

  const req = await c.req.json<{
    titulo?: string
    sintoma?: string
    dataInicio?: string
    dataResolucao?: string | null
    trocaIdResolveu?: number | null
    pecaSuspeitaIds?: number[]
    observacoes?: string | null
  }>()

  const titulo = req.titulo ?? existing.titulo
  const sintoma = req.sintoma ?? existing.sintoma
  const dataInicio = req.dataInicio ?? existing.data_inicio
  const dataResolucao = req.dataResolucao ?? null
  let trocaIdResolveu: number | null = null
  if (req.trocaIdResolveu != null) {
    const troca = await c.env.DB.prepare(`SELECT id, carro_id FROM troca WHERE id = ?`)
      .bind(req.trocaIdResolveu)
      .first<{ id: number; carro_id: number }>()
    if (!troca || troca.carro_id !== carro.id) {
      return c.json({ error: 'Troca informada não pertence ao veículo atual' }, 403)
    }
    trocaIdResolveu = troca.id
  }
  const observacoes = req.observacoes ?? null

  await c.env.DB.prepare(
    `UPDATE problema
     SET titulo = ?, sintoma = ?, data_inicio = ?, data_resolucao = ?, troca_id_resolveu = ?, observacoes = ?
     WHERE id = ?`
  )
    .bind(titulo, sintoma, dataInicio, dataResolucao, trocaIdResolveu, observacoes, id)
    .run()

  if (Array.isArray(req.pecaSuspeitaIds)) {
    await c.env.DB.prepare(`DELETE FROM problema_peca_suspeita WHERE problema_id = ?`)
      .bind(id)
      .run()
    for (const pecaId of req.pecaSuspeitaIds) {
      await c.env.DB.prepare(
        `INSERT OR IGNORE INTO problema_peca_suspeita (problema_id, peca_id) VALUES (?, ?)`
      )
        .bind(id, pecaId)
        .run()
    }
  }

  const updated = await fetchProblemaById(c.env.DB, id)
  return c.json(await buildProblemaDto(c.env.DB, updated!))
})

problemasRoutes.delete('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const existing = await c.env.DB.prepare(`SELECT carro_id FROM problema WHERE id = ?`)
    .bind(id)
    .first<{ carro_id: number }>()

  if (!existing) return c.json({ error: 'Problema não encontrado' }, 404)
  if (existing.carro_id !== carro.id) return c.json({ error: 'Acesso negado ao recurso' }, 403)

  await c.env.DB.prepare(`DELETE FROM problema_peca_suspeita WHERE problema_id = ?`).bind(id).run()
  await c.env.DB.prepare(`DELETE FROM problema WHERE id = ?`).bind(id).run()
  return c.body(null, 204)
})
