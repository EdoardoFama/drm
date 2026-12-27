import { Hono } from 'hono'
import { getCurrentCarro } from '../context'
import { csvEscapeSafe } from '../security'
import { round3, type AbastecimentoRow, type AppEnv, type LeituraKmRow, type TrocaJoinedRow } from '../types'

export const exportImportRoutes = new Hono<AppEnv>()

const MAX_IMPORT_ITEMS = 2000

exportImportRoutes.get('/export/csv', async (c) => {
  const carro = await getCurrentCarro(c)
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

  const lines = [
    'tipo,data,peca,categoria,km,valor,mao_de_obra,total,fornecedor,garantia_meses,observacoes',
  ]

  for (const t of results) {
    const mdo = t.mao_de_obra ?? 0
    const total = (t.valor ?? 0) + mdo
    lines.push(
      [
        t.tipo,
        t.data_troca,
        csvEscapeSafe(t.peca_nome),
        csvEscapeSafe(t.categoria_nome),
        t.km ?? '',
        t.valor ?? 0,
        t.mao_de_obra ?? '',
        total,
        csvEscapeSafe(t.fornecedor),
        t.garantia_meses ?? '',
        csvEscapeSafe(t.observacoes),
      ].join(',')
    )
  }

  return new Response('\uFEFF' + lines.join('\n') + '\n', {
    headers: {
      'Content-Type': 'text/csv; charset=UTF-8',
      'Content-Disposition': 'attachment; filename="historico_manutencao.csv"',
    },
  })
})

exportImportRoutes.get('/export/json', async (c) => {
  const carro = await getCurrentCarro(c)
  const db = c.env.DB

  const [trocasRes, abastRes, leiturasRes, problemasRes] = await Promise.all([
    db
      .prepare(
        `SELECT t.*, p.nome AS peca_nome, cp.nome AS categoria_nome
         FROM troca t
         JOIN peca p ON p.id = t.peca_id
         JOIN categoria_peca cp ON cp.id = p.categoria_id
         WHERE t.carro_id = ?
         ORDER BY t.data_troca DESC, t.id DESC`
      )
      .bind(carro.id)
      .all<TrocaJoinedRow>(),

    db
      .prepare(`SELECT * FROM abastecimento WHERE carro_id = ? ORDER BY data DESC, id DESC`)
      .bind(carro.id)
      .all<AbastecimentoRow>(),

    db
      .prepare(`SELECT * FROM leitura_km WHERE carro_id = ? ORDER BY data DESC, id DESC`)
      .bind(carro.id)
      .all<LeituraKmRow>(),

    db
      .prepare(`SELECT * FROM problema WHERE carro_id = ? ORDER BY data_inicio DESC, id DESC`)
      .bind(carro.id)
      .all<{
        id: number
        titulo: string
        sintoma: string
        data_inicio: string
        data_resolucao: string | null
        observacoes: string | null
      }>(),
  ])

  const problemas = []
  for (const p of problemasRes.results) {
    const { results: sus } = await db
      .prepare(
        `SELECT pc.nome FROM problema_peca_suspeita pps
         JOIN peca pc ON pc.id = pps.peca_id
         WHERE pps.problema_id = ?`
      )
      .bind(p.id)
      .all<{ nome: string }>()

    problemas.push({
      id: p.id,
      titulo: p.titulo,
      sintoma: p.sintoma,
      dataInicio: p.data_inicio,
      dataResolucao: p.data_resolucao,
      status: p.data_resolucao != null ? 'RESOLVIDO' : 'ABERTO',
      pecasSuspeitas: sus.map((s) => s.nome),
      observacoes: p.observacoes,
    })
  }

  const payload = {
    exportadoEm: new Date().toISOString(),
    carro: {
      modelo: carro.modelo,
      ano: carro.ano,
      motor: carro.motor,
      versao: carro.versao,
      placa: carro.placa,
      cor: carro.cor,
      kmAtual: carro.km_atual,
      observacoes: carro.observacoes,
      tipoVeiculo: carro.tipo_veiculo || 'CARRO',
    },
    trocas: trocasRes.results.map((t) => ({
      id: t.id,
      tipo: t.tipo,
      data: t.data_troca,
      peca: t.peca_nome,
      categoria: t.categoria_nome,
      km: t.km,
      valor: t.valor,
      maoDeObra: t.mao_de_obra,
      fornecedor: t.fornecedor,
      garantiaMeses: t.garantia_meses,
      observacoes: t.observacoes,
    })),
    abastecimentos: abastRes.results.map((a) => ({
      id: a.id,
      data: a.data,
      km: a.km,
      kmAndados: a.km_andados,
      litros: a.litros,
      valorLitro: a.valor_litro,
      valorTotal: a.valor_total,
      tipoCombustivel: a.tipo_combustivel,
      posto: a.posto,
      tanqueCheio: Boolean(a.tanque_cheio),
      observacoes: a.observacoes,
    })),
    leiturasKm: leiturasRes.results.map((l) => ({
      id: l.id,
      data: l.data,
      km: l.km,
      observacoes: l.observacoes,
    })),
    problemas,
  }

  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'Content-Disposition': 'attachment; filename="backup_manutencao.json"',
    },
  })
})

/**
 * Importador de Backup JSON (compatível 100% com o backup_manutencao.json exportado pelo sistema Java/Supabase).
 * Permite migrar todos os dados reais para o Cloudflare D1 com 1 clique.
 */
exportImportRoutes.post('/import/json', async (c) => {
  const carro = await getCurrentCarro(c)
  const db = c.env.DB
  const tipoVeiculo = (carro.tipo_veiculo || 'CARRO').toUpperCase()

  const payload = await c.req.json<{
    carro?: {
      modelo?: string
      ano?: number
      motor?: string
      versao?: string
      placa?: string
      cor?: string
      kmAtual?: number
      observacoes?: string
    }
    trocas?: Array<{
      tipo?: string
      data: string
      peca: string
      categoria?: string
      km?: number | null
      valor?: number
      maoDeObra?: number | null
      fornecedor?: string | null
      garantiaMeses?: number | null
      observacoes?: string | null
    }>
    abastecimentos?: Array<{
      data: string
      km?: number | null
      kmAndados?: number | null
      litros?: number | null
      valorLitro?: number | null
      valorTotal: number
      tipoCombustivel?: string | null
      posto?: string | null
      tanqueCheio?: boolean
      observacoes?: string | null
    }>
    leiturasKm?: Array<{
      data: string
      km: number
      observacoes?: string | null
    }>
    problemas?: Array<{
      titulo: string
      sintoma: string
      dataInicio: string
      dataResolucao?: string | null
      pecasSuspeitas?: string[]
      observacoes?: string | null
    }>
  }>()

  if (
    (payload.trocas?.length ?? 0) > MAX_IMPORT_ITEMS ||
    (payload.abastecimentos?.length ?? 0) > MAX_IMPORT_ITEMS ||
    (payload.leiturasKm?.length ?? 0) > MAX_IMPORT_ITEMS ||
    (payload.problemas?.length ?? 0) > MAX_IMPORT_ITEMS
  ) {
    return c.json(
      { error: `Limite máximo de ${MAX_IMPORT_ITEMS} itens por seção na importação.` },
      400
    )
  }

  let trocasImportadas = 0
  let abastecimentosImportados = 0
  let leiturasImportadas = 0
  let problemasImportados = 0

  // 1. Atualiza metadados do veículo se informados
  if (payload.carro) {
    const pc = payload.carro
    await db
      .prepare(
        `UPDATE carro
         SET modelo = COALESCE(?, modelo),
             ano = COALESCE(?, ano),
             motor = COALESCE(?, motor),
             versao = COALESCE(?, versao),
             placa = COALESCE(?, placa),
             cor = COALESCE(?, cor),
             km_atual = MAX(km_atual, COALESCE(?, km_atual)),
             observacoes = COALESCE(?, observacoes)
         WHERE id = ?`
      )
      .bind(
        pc.modelo ?? null,
        pc.ano ?? null,
        pc.motor ?? null,
        pc.versao ?? null,
        pc.placa ?? null,
        pc.cor ?? null,
        pc.kmAtual ?? null,
        pc.observacoes ?? null,
        carro.id
      )
      .run()
  }

  // Helper para obter/criar categoria e peça
  async function ensurePeca(pecaNome: string, categoriaNome?: string): Promise<number> {
    const catName = (categoriaNome || 'Motor').trim()
    await db
      .prepare(`INSERT OR IGNORE INTO categoria_peca (nome) VALUES (?)`)
      .bind(catName)
      .run()

    const cat = await db
      .prepare(`SELECT id FROM categoria_peca WHERE nome = ?`)
      .bind(catName)
      .first<{ id: number }>()

    const existing = await db
      .prepare(
        `SELECT id FROM peca WHERE LOWER(nome) = LOWER(?) AND UPPER(COALESCE(tipo_veiculo, 'CARRO')) IN (?, 'TODOS') LIMIT 1`
      )
      .bind(pecaNome.trim(), tipoVeiculo)
      .first<{ id: number }>()

    if (existing) return existing.id

    const created = await db
      .prepare(`INSERT INTO peca (nome, categoria_id, tipo_veiculo) VALUES (?, ?, ?)`)
      .bind(pecaNome.trim(), cat!.id, tipoVeiculo)
      .run()

    return Number(created.meta.last_row_id)
  }

  // 2. Importa trocas (ignorando duplicatas exatas)
  for (const t of payload.trocas ?? []) {
    if (!t.peca || !t.data) continue
    const pecaId = await ensurePeca(t.peca, t.categoria)
    const tipo = t.tipo || 'SERVICO'
    const valor = t.valor ?? 0
    const mdo = t.maoDeObra ?? 0

    const dup = await db
      .prepare(
        `SELECT id FROM troca
         WHERE carro_id = ? AND peca_id = ? AND tipo = ? AND data_troca = ? AND ABS(valor - ?) < 0.01
         LIMIT 1`
      )
      .bind(carro.id, pecaId, tipo, t.data, valor)
      .first<{ id: number }>()

    if (dup) continue

    await db
      .prepare(
        `INSERT INTO troca (carro_id, peca_id, tipo, data_troca, km, valor, mao_de_obra, fornecedor, garantia_meses, observacoes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        carro.id,
        pecaId,
        tipo,
        t.data,
        t.km ?? null,
        valor,
        mdo,
        t.fornecedor ?? null,
        t.garantiaMeses ?? null,
        t.observacoes ?? null
      )
      .run()

    trocasImportadas++
  }

  // 3. Importa abastecimentos
  for (const a of payload.abastecimentos ?? []) {
    if (!a.data || a.valorTotal == null) continue
    const dup = await db
      .prepare(
        `SELECT id FROM abastecimento
         WHERE carro_id = ? AND data = ? AND ABS(valor_total - ?) < 0.01
         LIMIT 1`
      )
      .bind(carro.id, a.data, a.valorTotal)
      .first<{ id: number }>()

    if (dup) continue

    const vLitro =
      a.valorLitro ??
      (a.litros != null && a.litros > 0 ? round3(a.valorTotal / a.litros) : null)

    await db
      .prepare(
        `INSERT INTO abastecimento (carro_id, data, km, km_andados, litros, valor_litro, valor_total, tipo_combustivel, posto, tanque_cheio, observacoes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        carro.id,
        a.data,
        a.km ?? null,
        a.kmAndados ?? null,
        a.litros ?? null,
        vLitro,
        a.valorTotal,
        a.tipoCombustivel ?? 'Gasolina',
        a.posto ?? null,
        a.tanqueCheio === false ? 0 : 1,
        a.observacoes ?? null
      )
      .run()

    abastecimentosImportados++
  }

  // 4. Importa leituras de hodômetro
  for (const l of payload.leiturasKm ?? []) {
    if (!l.data || l.km == null) continue
    const dup = await db
      .prepare(`SELECT id FROM leitura_km WHERE carro_id = ? AND data = ? AND km = ? LIMIT 1`)
      .bind(carro.id, l.data, l.km)
      .first<{ id: number }>()

    if (dup) continue

    await db
      .prepare(`INSERT INTO leitura_km (carro_id, data, km, observacoes) VALUES (?, ?, ?, ?)`)
      .bind(carro.id, l.data, l.km, l.observacoes ?? null)
      .run()

    leiturasImportadas++
  }

  // 5. Importa problemas
  for (const p of payload.problemas ?? []) {
    if (!p.titulo || !p.dataInicio) continue
    const dup = await db
      .prepare(`SELECT id FROM problema WHERE carro_id = ? AND titulo = ? AND data_inicio = ? LIMIT 1`)
      .bind(carro.id, p.titulo, p.dataInicio)
      .first<{ id: number }>()

    if (dup) continue

    const res = await db
      .prepare(
        `INSERT INTO problema (carro_id, titulo, sintoma, data_inicio, data_resolucao, observacoes)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(
        carro.id,
        p.titulo,
        p.sintoma || '',
        p.dataInicio,
        p.dataResolucao ?? null,
        p.observacoes ?? null
      )
      .run()

    const probId = Number(res.meta.last_row_id)
    for (const nomePeca of p.pecasSuspeitas ?? []) {
      const pecaId = await ensurePeca(nomePeca)
      await db
        .prepare(`INSERT OR IGNORE INTO problema_peca_suspeita (problema_id, peca_id) VALUES (?, ?)`)
        .bind(probId, pecaId)
        .run()
    }

    problemasImportados++
  }

  return c.json({
    status: 'ok',
    importados: {
      trocas: trocasImportadas,
      abastecimentos: abastecimentosImportados,
      leiturasKm: leiturasImportadas,
      problemas: problemasImportados,
    },
  })
})
