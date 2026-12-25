import { Hono } from 'hono'
import { getCurrentCarro } from '../context'
import {
  ALLOWED_ATTACHMENT_EXTENSIONS,
  MAX_ATTACHMENT_BYTES,
  sanitizeDownloadFilename,
  validateUploadedFile,
} from '../security'
import { deleteBinaryFile, readBinaryFile, saveBinaryFile } from '../storage'
import type { AnexoRow, AppEnv } from '../types'

export const anexosRoutes = new Hono<AppEnv>()

function toAnexoDto(a: AnexoRow) {
  return {
    id: a.id,
    trocaId: a.troca_id,
    tipo: a.tipo,
    nomeArquivo: a.nome_arquivo,
    descricao: a.descricao,
    criadoEm: a.criado_em,
  }
}

anexosRoutes.get('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const trocaId = Number(c.req.query('trocaId'))
  if (!Number.isFinite(trocaId)) return c.json([])

  const troca = await c.env.DB.prepare(`SELECT id, carro_id FROM troca WHERE id = ?`)
    .bind(trocaId)
    .first<{ id: number; carro_id: number }>()

  if (!troca || troca.carro_id !== carro.id) {
    return c.json({ error: 'Acesso negado à troca' }, 403)
  }

  const { results } = await c.env.DB.prepare(
    `SELECT * FROM anexo WHERE troca_id = ? ORDER BY criado_em DESC, id DESC`
  )
    .bind(trocaId)
    .all<AnexoRow>()

  return c.json(results.map(toAnexoDto))
})

anexosRoutes.post('/', async (c) => {
  const carro = await getCurrentCarro(c)
  const body = await c.req.parseBody()
  const file = body['file']
  const trocaId = Number(body['trocaId'])
  const descricao = typeof body['descricao'] === 'string' ? body['descricao'] : null

  if (!(file instanceof File) || !Number.isFinite(trocaId)) {
    return c.json({ error: 'Arquivo ou trocaId inválido' }, 400)
  }

  const troca = await c.env.DB.prepare(`SELECT id, carro_id FROM troca WHERE id = ?`)
    .bind(trocaId)
    .first<{ id: number; carro_id: number }>()

  if (!troca || troca.carro_id !== carro.id) {
    return c.json({ error: 'Acesso negado à troca' }, 403)
  }

  const validated = validateUploadedFile(file, ALLOWED_ATTACHMENT_EXTENSIONS, MAX_ATTACHMENT_BYTES)
  if (!validated.ok) {
    return c.json({ error: validated.error }, validated.status)
  }

  const { ext, safeName, contentType } = validated.value
  const key = `anexos/anexo-${crypto.randomUUID()}${ext}`

  await saveBinaryFile(c.env, key, await file.arrayBuffer(), contentType)

  const nowIso = new Date().toISOString()
  const res = await c.env.DB.prepare(
    `INSERT INTO anexo (troca_id, tipo, nome_arquivo, caminho, descricao, criado_em)
     VALUES (?, 'NOTA', ?, ?, ?, ?)`
  )
    .bind(trocaId, safeName, key, descricao, nowIso)
    .run()

  const created = await c.env.DB.prepare(`SELECT * FROM anexo WHERE id = ?`)
    .bind(res.meta.last_row_id)
    .first<AnexoRow>()

  return c.json(toAnexoDto(created!))
})

anexosRoutes.get('/:id/download', async (c) => {
  const id = Number(c.req.param('id'))
  const username = c.get('username')

  const anexo = await c.env.DB.prepare(
    `SELECT a.*, cr.usuario
     FROM anexo a
     JOIN troca t ON t.id = a.troca_id
     JOIN carro cr ON cr.id = t.carro_id
     WHERE a.id = ?`
  )
    .bind(id)
    .first<AnexoRow & { usuario: string }>()

  if (!anexo || anexo.usuario !== username) return c.notFound()

  const stored = await readBinaryFile(c.env, anexo.caminho)
  if (!stored) return c.notFound()

  return new Response(stored.data, {
    headers: {
      'Content-Type': stored.contentType,
      'Content-Disposition': `inline; filename="${sanitizeDownloadFilename(anexo.nome_arquivo)}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=300',
    },
  })
})

anexosRoutes.delete('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const username = c.get('username')

  const anexo = await c.env.DB.prepare(
    `SELECT a.*, cr.usuario
     FROM anexo a
     JOIN troca t ON t.id = a.troca_id
     JOIN carro cr ON cr.id = t.carro_id
     WHERE a.id = ?`
  )
    .bind(id)
    .first<AnexoRow & { usuario: string }>()

  if (!anexo) return c.notFound()
  if (anexo.usuario !== username) return c.json({ error: 'Acesso negado' }, 403)

  await deleteBinaryFile(c.env, anexo.caminho)
  await c.env.DB.prepare(`DELETE FROM anexo WHERE id = ?`).bind(id).run()
  return c.body(null, 204)
})
