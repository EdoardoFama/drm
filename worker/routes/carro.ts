import { Hono } from 'hono'
import { getCurrentCarro } from '../context'
import { ALLOWED_IMAGE_EXTENSIONS, MAX_PHOTO_BYTES, validateUploadedFile } from '../security'
import { deleteBinaryFile, readBinaryFile, saveBinaryFile } from '../storage'
import type { AppEnv, CarroRow } from '../types'

export const carroRoutes = new Hono<AppEnv>()

function toCarroDto(c: CarroRow) {
  return {
    id: c.id,
    modelo: c.modelo,
    ano: c.ano,
    motor: c.motor ?? '',
    versao: c.versao ?? '',
    placa: c.placa ?? '',
    kmAtual: c.km_atual ?? 0,
    cor: c.cor ?? '',
    fotoUrl: c.foto_path ? `/api/carro/${c.id}/foto` : null,
    observacoes: c.observacoes ?? '',
    tipoVeiculo: c.tipo_veiculo || 'CARRO',
  }
}

carroRoutes.get('/', async (c) => {
  const carro = await getCurrentCarro(c)
  return c.json(toCarroDto(carro))
})

carroRoutes.get('/list', async (c) => {
  const username = c.get('username')
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM carro WHERE usuario = ? ORDER BY id ASC`
  )
    .bind(username)
    .all<CarroRow>()

  return c.json(results.map(toCarroDto))
})

carroRoutes.post('/new', async (c) => {
  const username = c.get('username')
  const req = await c.req.json<{
    modelo?: string
    ano?: number
    motor?: string
    versao?: string
    placa?: string
    kmAtual?: number
    cor?: string
    observacoes?: string
    tipoVeiculo?: string
  }>()

  const modelo = req.modelo ?? 'Novo Veículo'
  const ano = req.ano ?? 2026
  const motor = req.motor ?? ''
  const versao = req.versao ?? ''
  const placa = req.placa ?? ''
  const kmAtual = req.kmAtual ?? 0
  const cor = req.cor ?? ''
  const observacoes = req.observacoes ?? ''
  const requestedTipo = req.tipoVeiculo?.trim().toUpperCase()
  const isHb20 = modelo.toLowerCase().includes('hb20')
  const tipo =
    requestedTipo && requestedTipo !== ''
      ? requestedTipo === 'CARRO' && isHb20
        ? 'HB20'
        : requestedTipo
      : modelo.toLowerCase().includes('moto')
        ? 'MOTO'
        : isHb20
          ? 'HB20'
          : 'CARRO'

  const res = await c.env.DB.prepare(
    `INSERT INTO carro (modelo, ano, motor, versao, placa, km_atual, cor, observacoes, usuario, tipo_veiculo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(modelo, ano, motor, versao, placa, kmAtual, cor, observacoes, username, tipo)
    .run()

  const created = await c.env.DB.prepare(`SELECT * FROM carro WHERE id = ?`)
    .bind(res.meta.last_row_id)
    .first<CarroRow>()

  return c.json(toCarroDto(created!))
})

carroRoutes.put('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const req = await c.req.json<{
    modelo?: string
    ano?: number
    motor?: string
    versao?: string
    placa?: string
    kmAtual?: number
    cor?: string
    observacoes?: string
    tipoVeiculo?: string
  }>()

  const modelo = req.modelo !== undefined ? req.modelo : carro.modelo
  const ano = req.ano !== undefined ? req.ano : carro.ano
  const motor = req.motor !== undefined ? req.motor : carro.motor
  const versao = req.versao !== undefined ? req.versao : carro.versao
  const placa = req.placa !== undefined ? req.placa : carro.placa
  const kmAtual = req.kmAtual !== undefined ? req.kmAtual : carro.km_atual
  const cor = req.cor !== undefined ? req.cor : carro.cor
  const observacoes = req.observacoes !== undefined ? req.observacoes : carro.observacoes
  const tipo =
    req.tipoVeiculo && req.tipoVeiculo.trim() !== ''
      ? req.tipoVeiculo.toUpperCase()
      : carro.tipo_veiculo || 'CARRO'

  await c.env.DB.prepare(
    `UPDATE carro
     SET modelo = ?, ano = ?, motor = ?, versao = ?, placa = ?, km_atual = ?, cor = ?, observacoes = ?, tipo_veiculo = ?
     WHERE id = ?`
  )
    .bind(modelo, ano, motor, versao, placa, kmAtual, cor, observacoes, tipo, carro.id)
    .run()

  const updated = await c.env.DB.prepare(`SELECT * FROM carro WHERE id = ?`)
    .bind(carro.id)
    .first<CarroRow>()

  return c.json(toCarroDto(updated!))
})

carroRoutes.post('/foto', async (c) => {
  const carro = await getCurrentCarro(c)
  const body = await c.req.parseBody()
  const file = body['file']

  if (!(file instanceof File)) {
    return c.json({ error: 'Arquivo inválido' }, 400)
  }

  const validated = validateUploadedFile(file, ALLOWED_IMAGE_EXTENSIONS, MAX_PHOTO_BYTES)
  if (!validated.ok) {
    return c.json({ error: validated.error }, validated.status)
  }

  const { ext, contentType } = validated.value
  const key = `carros/carro-${carro.id}-${crypto.randomUUID()}${ext}`

  if (carro.foto_path) {
    await deleteBinaryFile(c.env, carro.foto_path)
  }

  await saveBinaryFile(c.env, key, await file.arrayBuffer(), contentType)
  await c.env.DB.prepare(`UPDATE carro SET foto_path = ? WHERE id = ?`)
    .bind(key, carro.id)
    .run()

  const updated = await c.env.DB.prepare(`SELECT * FROM carro WHERE id = ?`)
    .bind(carro.id)
    .first<CarroRow>()

  return c.json(toCarroDto(updated!))
})

carroRoutes.get('/foto', async (c) => {
  const carro = await getCurrentCarro(c)
  if (!carro.foto_path) return c.notFound()
  const stored = await readBinaryFile(c.env, carro.foto_path)
  if (!stored) return c.notFound()
  return new Response(stored.data, {
    headers: {
      'Content-Type': stored.contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=300',
    },
  })
})

carroRoutes.get('/:id/foto', async (c) => {
  const username = c.get('username')
  const id = Number(c.req.param('id'))
  const carro = await c.env.DB.prepare(`SELECT * FROM carro WHERE id = ?`)
    .bind(id)
    .first<CarroRow>()

  if (!carro || carro.usuario !== username || !carro.foto_path) {
    return c.notFound()
  }

  const stored = await readBinaryFile(c.env, carro.foto_path)
  if (!stored) return c.notFound()

  return new Response(stored.data, {
    headers: {
      'Content-Type': stored.contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=300',
    },
  })
})

carroRoutes.delete('/:id', async (c) => {
  const username = c.get('username')
  const id = Number(c.req.param('id'))

  if (!Number.isFinite(id) || id <= 0) {
    return c.json({ error: 'ID de veículo inválido.' }, 400)
  }

  const carro = await c.env.DB.prepare(`SELECT * FROM carro WHERE id = ?`)
    .bind(id)
    .first<CarroRow>()

  if (!carro || carro.usuario.toLowerCase() !== username.toLowerCase()) {
    return c.json({ error: 'Veículo não encontrado ou não pertence a esta conta.' }, 404)
  }

  // Remove foto do veículo e anexos binários das trocas deste veículo
  if (carro.foto_path) {
    await deleteBinaryFile(c.env, carro.foto_path).catch(() => {})
  }

  const { results: anexos } = await c.env.DB.prepare(
    `SELECT a.caminho FROM anexo a
     JOIN troca t ON t.id = a.troca_id
     WHERE t.carro_id = ?`
  )
    .bind(id)
    .all<{ caminho: string }>()

  for (const ax of anexos) {
    await deleteBinaryFile(c.env, ax.caminho).catch(() => {})
  }

  // Limpeza em cascata segura de todos os registros dependentes
  await c.env.DB.prepare(
    `DELETE FROM anexo WHERE troca_id IN (SELECT id FROM troca WHERE carro_id = ?)`
  )
    .bind(id)
    .run()
  await c.env.DB.prepare(
    `DELETE FROM problema_peca_suspeita WHERE problema_id IN (SELECT id FROM problema WHERE carro_id = ?)`
  )
    .bind(id)
    .run()
  await c.env.DB.prepare(`DELETE FROM problema WHERE carro_id = ?`).bind(id).run()
  await c.env.DB.prepare(`DELETE FROM troca WHERE carro_id = ?`).bind(id).run()
  await c.env.DB.prepare(`DELETE FROM abastecimento WHERE carro_id = ?`).bind(id).run()
  await c.env.DB.prepare(`DELETE FROM leitura_km WHERE carro_id = ?`).bind(id).run()
  await c.env.DB.prepare(`DELETE FROM despesa_fixa WHERE carro_id = ?`).bind(id).run().catch(() => {})
  await c.env.DB.prepare(`DELETE FROM notificacao_alerta_log WHERE carro_id = ?`).bind(id).run().catch(() => {})
  await c.env.DB.prepare(`DELETE FROM dossie_compartilhado WHERE carro_id = ?`).bind(id).run().catch(() => {})
  await c.env.DB.prepare(`DELETE FROM carro WHERE id = ?`).bind(id).run()

  return c.body(null, 204)
})
