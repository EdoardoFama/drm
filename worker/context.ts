import { HTTPException } from 'hono/http-exception'
import type { AppContext, CarroRow, TrocaJoinedRow } from './types'

/**
 * Equivalente ao UserContextService.getCarroDoUsuarioAtual() do backend Java.
 * Respeita o header X-Vehicle-Id (ou query ?carroId=) validando propriedade por usuário.
 */
export async function getCurrentCarro(c: AppContext): Promise<CarroRow> {
  const username = c.get('username')
  if (!username) {
    throw new HTTPException(401, { message: 'Não autenticado' })
  }
  const headerId = c.req.header('X-Vehicle-Id') || c.req.query('carroId')

  if (headerId && headerId.trim() !== '') {
    const vehicleId = Number(headerId)
    if (Number.isFinite(vehicleId) && vehicleId > 0) {
      const found = await c.env.DB.prepare(`SELECT * FROM carro WHERE id = ?`)
        .bind(vehicleId)
        .first<CarroRow>()

      if (!found || found.usuario !== username) {
        throw new HTTPException(403, {
          message: 'Veículo não pertence ao usuário ou não encontrado',
        })
      }
      return found
    }
  }

  const first = await c.env.DB.prepare(
    `SELECT * FROM carro WHERE usuario = ? ORDER BY id ASC LIMIT 1`
  )
    .bind(username)
    .first<CarroRow>()

  if (first) return first

  const lowerUser = username.toLowerCase()
  const isLuisPaulo = lowerUser === 'luispaulo'
  const defaultModelo = isLuisPaulo
    ? 'Hyundai HB20'
    : lowerUser === 'tigo5x'
      ? 'Tigo 5X'
      : 'Meu Carro'
  const defaultAno = isLuisPaulo ? 2015 : 2026
  const defaultMotor = isLuisPaulo ? '1.0 12V Kappa Flex (3 cilindros, 80 cv)' : ''
  const defaultVersao = isLuisPaulo ? 'Comfort Plus' : ''
  const defaultObs = isLuisPaulo
    ? 'Hyundai HB20 1.0 Comfort Plus 2015 (3 cilindros, câmbio manual 5M, aro 14 — 175/70 R14) — Carro de Luis Paulo'
    : ''
  const defaultTipo = isLuisPaulo ? 'HB20' : 'CARRO'

  const res = await c.env.DB.prepare(
    `INSERT INTO carro (modelo, ano, motor, versao, placa, km_atual, cor, observacoes, usuario, tipo_veiculo)
     VALUES (?, ?, ?, ?, '', 0, '', ?, ?, ?)`
  )
    .bind(defaultModelo, defaultAno, defaultMotor, defaultVersao, defaultObs, username, defaultTipo)
    .run()

  const created = await c.env.DB.prepare(`SELECT * FROM carro WHERE id = ?`)
    .bind(res.meta.last_row_id)
    .first<CarroRow>()

  return created!
}

/**
 * Equivalente ao TrocaRepository.ultimaTrocaDeCadaPeca(carroId):
 * retorna a troca com maior data_troca (desempatando por maior id) para cada peca_id.
 */
export async function getUltimaTrocaPorPeca(
  db: D1Database,
  carroId: number
): Promise<Map<number, TrocaJoinedRow>> {
  const { results } = await db
    .prepare(
      `SELECT t.*, p.nome AS peca_nome, cp.nome AS categoria_nome
       FROM troca t
       JOIN peca p ON p.id = t.peca_id
       JOIN categoria_peca cp ON cp.id = p.categoria_id
       WHERE t.carro_id = ?
         AND t.id IN (
           SELECT MAX(t2.id)
           FROM troca t2
           JOIN (
             SELECT peca_id, MAX(data_troca) AS max_data
             FROM troca
             WHERE carro_id = ?
             GROUP BY peca_id
           ) m ON t2.peca_id = m.peca_id AND t2.data_troca = m.max_data
           WHERE t2.carro_id = ?
           GROUP BY t2.peca_id
         )`
    )
    .bind(carroId, carroId, carroId)
    .all<TrocaJoinedRow>()

  const map = new Map<number, TrocaJoinedRow>()
  for (const row of results) {
    map.set(row.peca_id, row)
  }
  return map
}

/**
 * Atualiza automaticamente o hodômetro oficial do veículo sempre que um lançamento
 * (Abastecimento, Serviço, Compra ou Leitura de KM) registrar um KM superior ao atual.
 */
export async function syncCarroKmIfHigher(
  db: D1Database,
  carroId: number,
  km: number | null | undefined
): Promise<void> {
  if (km == null || !Number.isFinite(km) || km <= 0) return
  await db
    .prepare(`UPDATE carro SET km_atual = MAX(COALESCE(km_atual, 0), ?) WHERE id = ?`)
    .bind(Math.round(km), carroId)
    .run()
}
