import { Hono } from 'hono'
import { getCurrentCarro } from '../context'
import { round2, round3, todayISO, type AbastecimentoRow, type AppEnv } from '../types'

export const combustivelRoutes = new Hono<AppEnv>()

interface AbastCalc extends AbastecimentoRow {
  kmCalculado: number | null
}

export function recalcularKmAbsoluto(ordemAsc: AbastecimentoRow[]): AbastCalc[] {
  let ultimoKmAbsoluto: number | null = null
  return ordemAsc.map((a) => {
    let kmCalc = a.km
    if (kmCalc != null) {
      ultimoKmAbsoluto = kmCalc
    } else if (a.km_andados != null && ultimoKmAbsoluto != null) {
      kmCalc = ultimoKmAbsoluto + a.km_andados
      ultimoKmAbsoluto = kmCalc
    }
    return { ...a, kmCalculado: kmCalc }
  })
}

function toDto(a: AbastCalc, kmPorLitro: number | null) {
  return {
    id: a.id,
    data: a.data,
    km: a.kmCalculado,
    kmAndados: a.km_andados,
    litros: a.litros,
    valorLitro: a.valor_litro,
    valorTotal: a.valor_total,
    tipoCombustivel: a.tipo_combustivel,
    posto: a.posto,
    tanqueCheio: Boolean(a.tanque_cheio),
    observacoes: a.observacoes,
    kmPorLitro,
  }
}

combustivelRoutes.get('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const anoParam = c.req.query('ano')
  const mesParam = c.req.query('mes')
  const postoParam = c.req.query('posto')?.trim()
  const tipoParam = c.req.query('tipo')?.trim()

  const ano = anoParam ? Number(anoParam) : null
  const mes = mesParam ? Number(mesParam) : null

  const { results: rawAsc } = await c.env.DB.prepare(
    `SELECT * FROM abastecimento WHERE carro_id = ? ORDER BY data ASC, id ASC`
  )
    .bind(carro.id)
    .all<AbastecimentoRow>()

  const ordemAsc = recalcularKmAbsoluto(rawAsc)

  const dtos: ReturnType<typeof toDto>[] = []
  let anterior: AbastCalc | null = null
  let somaKmL = 0
  let kmlCount = 0

  for (const a of ordemAsc) {
    let kmL: number | null = null
    if (
      anterior != null &&
      a.kmCalculado != null &&
      anterior.kmCalculado != null &&
      a.kmCalculado > anterior.kmCalculado &&
      a.litros != null &&
      a.litros > 0
    ) {
      const diffKm = a.kmCalculado - anterior.kmCalculado
      kmL = round2(diffKm / a.litros)
      somaKmL += kmL
      kmlCount++
    }
    anterior = a
    dtos.push(toDto(a, kmL))
  }

  let kmAtualCalculado: number | null = null
  for (const a of ordemAsc) {
    if (a.kmCalculado != null) kmAtualCalculado = a.kmCalculado
  }

  const postos = Array.from(
    new Set(
      ordemAsc
        .map((a) => a.posto?.trim() || '')
        .filter((p) => p !== '')
    )
  ).sort((a, b) => a.localeCompare(b))

  const tipos = Array.from(
    new Set(
      ordemAsc
        .map((a) => a.tipo_combustivel?.trim() || '')
        .filter((t) => t !== '')
    )
  ).sort((a, b) => a.localeCompare(b))

  let filtrados = [...dtos]
  if (ano != null && Number.isFinite(ano)) {
    const prefix = `${ano}-`
    filtrados = filtrados.filter((d) => d.data.startsWith(prefix))
  }
  if (mes != null && mes >= 1 && mes <= 12) {
    const mesStr = String(mes).padStart(2, '0')
    filtrados = filtrados.filter((d) => d.data.slice(5, 7) === mesStr)
  }
  if (postoParam) {
    const lower = postoParam.toLowerCase()
    filtrados = filtrados.filter((d) => d.posto && d.posto.toLowerCase().includes(lower))
  }
  if (tipoParam) {
    const lower = tipoParam.toLowerCase()
    filtrados = filtrados.filter(
      (d) => d.tipoCombustivel && d.tipoCombustivel.toLowerCase() === lower
    )
  }

  filtrados.sort((x, y) => y.data.localeCompare(x.data) || y.id - x.id)

  const gastoTotal = round2(
    filtrados.reduce((acc, d) => acc + (d.valorTotal ?? 0), 0)
  )
  const totalLitros = round3(
    filtrados.reduce((acc, d) => acc + (d.litros ?? 0), 0)
  )
  const valorLitroMedio = totalLitros > 0 ? round3(gastoTotal / totalLitros) : 0
  const consumoMedio = kmlCount > 0 ? round2(somaKmL / kmlCount) : 0

  let totalKm: number | null = null
  const kms = filtrados
    .map((d) => d.km)
    .filter((k): k is number => k != null)
    .sort((a, b) => a - b)
  if (kms.length >= 2) {
    const diff = kms[kms.length - 1] - kms[0]
    if (diff > 0) totalKm = diff
  }

  return c.json({
    abastecimentos: filtrados,
    consumoMedio,
    gastoTotal,
    valorLitroMedio,
    totalLitros,
    totalKm,
    kmAtualCalculado,
    postos,
    tipos,
  })
})

combustivelRoutes.post('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const req = await c.req.json<{
    data?: string | null
    km?: number | null
    kmAndados?: number | null
    litros?: number | null
    valorTotal?: number | null
    tipoCombustivel?: string | null
    posto?: string | null
    tanqueCheio?: boolean
    observacoes?: string | null
  }>()

  if (req.valorTotal == null) {
    return c.json({ error: 'valorTotal é obrigatório' }, 400)
  }

  const { results: rawExistentes } = await c.env.DB.prepare(
    `SELECT * FROM abastecimento WHERE carro_id = ? ORDER BY data ASC, id ASC`
  )
    .bind(carro.id)
    .all<AbastecimentoRow>()

  const existentes = recalcularKmAbsoluto(rawExistentes)

  const data = req.data || todayISO()
  const litros = req.litros ?? null
  const valorTotal = req.valorTotal
  const tipoCombustivel = req.tipoCombustivel ?? null
  const posto = req.posto ?? null
  const tanqueCheio = req.tanqueCheio !== undefined ? (req.tanqueCheio ? 1 : 0) : 1
  const observacoes = req.observacoes ?? null

  let km: number | null = null
  let kmAndados: number | null = null

  if (req.km != null) {
    km = req.km
    kmAndados = null
  } else if (req.kmAndados != null) {
    kmAndados = req.kmAndados
    let ultimoKm: number | null = null
    for (const e of existentes) {
      if (e.kmCalculado != null) ultimoKm = e.kmCalculado
    }
    if (ultimoKm != null) {
      km = ultimoKm + req.kmAndados
    }
  }

  const valorLitro = litros != null && litros > 0 ? round3(valorTotal / litros) : null

  const res = await c.env.DB.prepare(
    `INSERT INTO abastecimento (carro_id, data, km, km_andados, litros, valor_litro, valor_total, tipo_combustivel, posto, tanque_cheio, observacoes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      carro.id,
      data,
      km,
      kmAndados,
      litros,
      valorLitro,
      valorTotal,
      tipoCombustivel,
      posto,
      tanqueCheio,
      observacoes
    )
    .run()

  if (km != null && (carro.km_atual == null || km > carro.km_atual)) {
    await c.env.DB.prepare(`UPDATE carro SET km_atual = ? WHERE id = ?`)
      .bind(km, carro.id)
      .run()
  }

  const created = await c.env.DB.prepare(`SELECT * FROM abastecimento WHERE id = ?`)
    .bind(res.meta.last_row_id)
    .first<AbastecimentoRow>()

  return c.json(toDto({ ...created!, kmCalculado: created!.km }, null))
})

combustivelRoutes.put('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const existing = await c.env.DB.prepare(`SELECT * FROM abastecimento WHERE id = ?`)
    .bind(id)
    .first<AbastecimentoRow>()

  if (!existing) return c.json({ error: 'Abastecimento não encontrado' }, 404)
  if (existing.carro_id !== carro.id) return c.json({ error: 'Acesso negado ao recurso' }, 403)

  const req = await c.req.json<{
    data?: string | null
    km?: number | null
    kmAndados?: number | null
    litros?: number | null
    valorTotal?: number | null
    tipoCombustivel?: string | null
    posto?: string | null
    tanqueCheio?: boolean
    observacoes?: string | null
  }>()

  const data = req.data || existing.data
  const valorTotal = req.valorTotal ?? existing.valor_total
  const litros = req.litros !== undefined ? req.litros : existing.litros
  const tipoCombustivel =
    req.tipoCombustivel !== undefined ? req.tipoCombustivel : existing.tipo_combustivel
  const posto = req.posto !== undefined ? req.posto : existing.posto
  const tanqueCheio =
    req.tanqueCheio !== undefined ? (req.tanqueCheio ? 1 : 0) : existing.tanque_cheio
  const observacoes = req.observacoes !== undefined ? req.observacoes : existing.observacoes

  let km = existing.km
  let kmAndados = existing.km_andados

  if (req.km != null) {
    km = req.km
    kmAndados = null
  } else if (req.kmAndados != null) {
    kmAndados = req.kmAndados
    km = null
  }

  const valorLitro =
    litros != null && litros > 0 && valorTotal != null ? round3(valorTotal / litros) : null

  await c.env.DB.prepare(
    `UPDATE abastecimento
     SET data = ?, km = ?, km_andados = ?, litros = ?, valor_litro = ?, valor_total = ?, tipo_combustivel = ?, posto = ?, tanque_cheio = ?, observacoes = ?
     WHERE id = ?`
  )
    .bind(
      data,
      km,
      kmAndados,
      litros,
      valorLitro,
      valorTotal,
      tipoCombustivel,
      posto,
      tanqueCheio,
      observacoes,
      id
    )
    .run()

  if (km == null && kmAndados != null) {
    const { results: todosRaw } = await c.env.DB.prepare(
      `SELECT * FROM abastecimento WHERE carro_id = ? ORDER BY data ASC, id ASC`
    )
      .bind(carro.id)
      .all<AbastecimentoRow>()
    const recalc = recalcularKmAbsoluto(todosRaw)
    const found = recalc.find((e) => e.id === id)
    if (found?.kmCalculado != null) {
      await c.env.DB.prepare(`UPDATE abastecimento SET km = ? WHERE id = ?`)
        .bind(found.kmCalculado, id)
        .run()
    }
  }

  const updated = await c.env.DB.prepare(`SELECT * FROM abastecimento WHERE id = ?`)
    .bind(id)
    .first<AbastecimentoRow>()

  return c.json(toDto({ ...updated!, kmCalculado: updated!.km }, null))
})

combustivelRoutes.delete('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const carro = await getCurrentCarro(c)

  const existing = await c.env.DB.prepare(`SELECT carro_id FROM abastecimento WHERE id = ?`)
    .bind(id)
    .first<{ carro_id: number }>()

  if (!existing) return c.json({ error: 'Abastecimento não encontrado' }, 404)
  if (existing.carro_id !== carro.id) return c.json({ error: 'Acesso negado ao recurso' }, 403)

  await c.env.DB.prepare(`DELETE FROM abastecimento WHERE id = ?`).bind(id).run()
  return c.body(null, 204)
})
