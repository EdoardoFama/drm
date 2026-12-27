const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

/**
 * Retorna a data de hoje no fuso horário LOCAL do dispositivo (YYYY-MM-DD).
 * Evita o bug de `new Date().toISOString().split('T')[0]` que vira o dia às 21h no Brasil (UTC-3).
 */
export function todayLocalISO(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Formata datas ISO ou timestamps do SQLite ("YYYY-MM-DD HH:mm:ss") em pt-BR
 * sem gerar "Invalid Date" no iOS Safari/WebKit.
 */
export function formatDatePtBR(raw: string | null | undefined): string {
  if (!raw) return '—'
  const trimmed = raw.trim()
  let normalized = trimmed
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    normalized = `${trimmed}T00:00:00`
  } else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(trimmed)) {
    normalized = trimmed.replace(' ', 'T')
  }
  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('pt-BR')
}

/**
 * Redimensiona/comprime fotos grandes (ex.: câmera de iPhone 12–48MP > 5 MB)
 * para JPEG antes do upload, evitando erro 413 e formatos incompatíveis.
 */
export async function prepareImageForUpload(
  file: File,
  maxDimension = 1600,
  quality = 0.85
): Promise<File> {
  const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)
  if (!isImage || file.type === 'image/gif') return file

  const isStandardSmall =
    /\.(jpe?g|png|webp)$/i.test(file.name) && file.size <= 2 * 1024 * 1024
  if (isStandardSmall) return file

  try {
    const objectUrl = URL.createObjectURL(file)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('Falha ao decodificar imagem'))
        el.src = objectUrl
      })

      let { naturalWidth: w, naturalHeight: h } = img
      if (w <= 0 || h <= 0) return file

      if (w > maxDimension || h > maxDimension) {
        const ratio = Math.min(maxDimension / w, maxDimension / h)
        w = Math.round(w * ratio)
        h = Math.round(h * ratio)
      }

      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) return file
      ctx.drawImage(img, 0, 0, w, h)

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality)
      )
      if (!blob) return file

      const baseName = (file.name || 'foto').replace(/\.[^.]+$/, '')
      return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' })
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  } catch {
    return file
  }
}

/**
 * Faz download autenticado via fetch (enviando Authorization: Bearer + X-Vehicle-Id),
 * compatível com iOS Safari e iOS PWA standalone.
 */
export async function downloadAuthenticatedFile(
  path: string,
  fallbackFilename: string
): Promise<void> {
  const token = localStorage.getItem('jwt_token')
  const vehicleId = localStorage.getItem('vehicle_id')
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (vehicleId) headers['X-Vehicle-Id'] = vehicleId

  const res = await fetch(`${apiBase}${path}`, {
    credentials: 'include',
    headers,
  })

  if (res.status === 401) {
    localStorage.removeItem('jwt_token')
    localStorage.removeItem('cached_carro')
    window.location.href = '/login'
    return
  }

  if (!res.ok) {
    let msg = `Erro ${res.status} ao baixar arquivo.`
    try {
      const data = (await res.json()) as { error?: string }
      if (data?.error) msg = data.error
    } catch {
      // ignore
    }
    throw new Error(msg)
  }

  const blob = await res.blob()
  const disposition = res.headers.get('Content-Disposition') || ''
  const match = disposition.match(/filename="?([^"]+)"?/i)
  const filename = match?.[1] || fallbackFilename

  const blobUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = blobUrl
  link.download = filename
  link.rel = 'noopener noreferrer'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000)
}
