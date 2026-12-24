import type { Env } from './types'

export interface StoredFile {
  data: ArrayBuffer
  contentType: string
}

export function guessContentType(filename: string, fallback = 'application/octet-stream'): string {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.pdf')) return 'application/pdf'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.gif')) return 'image/gif'
  return fallback
}

/**
 * Salva arquivo binário no Cloudflare R2 (se o binding BUCKET estiver ativo)
 * ou faz fallback automático para a tabela file_storage no Cloudflare D1.
 */
export async function saveBinaryFile(
  env: Env,
  key: string,
  buffer: ArrayBuffer,
  contentType: string
): Promise<void> {
  if (env.BUCKET) {
    await env.BUCKET.put(key, buffer, {
      httpMetadata: { contentType },
    })
    return
  }

  await env.DB.prepare(
    `INSERT OR REPLACE INTO file_storage (key, content_type, data, criado_em)
     VALUES (?, ?, ?, datetime('now'))`
  )
    .bind(key, contentType, buffer)
    .run()
}

export async function readBinaryFile(env: Env, key: string): Promise<StoredFile | null> {
  if (env.BUCKET) {
    const obj = await env.BUCKET.get(key)
    if (obj) {
      const data = await obj.arrayBuffer()
      const contentType = obj.httpMetadata?.contentType || guessContentType(key)
      return { data, contentType }
    }
  }

  const row = await env.DB.prepare(
    `SELECT content_type, data FROM file_storage WHERE key = ?`
  )
    .bind(key)
    .first<{ content_type: string; data: ArrayBuffer | number[] }>()

  if (!row || !row.data) return null

  const buffer =
    row.data instanceof ArrayBuffer
      ? row.data
      : new Uint8Array(row.data).buffer

  return {
    data: buffer,
    contentType: row.content_type || guessContentType(key),
  }
}

export async function deleteBinaryFile(env: Env, key: string): Promise<void> {
  if (env.BUCKET) {
    try {
      await env.BUCKET.delete(key)
    } catch {}
  }
  try {
    await env.DB.prepare(`DELETE FROM file_storage WHERE key = ?`).bind(key).run()
  } catch {}
}
