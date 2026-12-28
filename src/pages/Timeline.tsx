import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'
import type { CombustivelResumo, DocumentosResponse, Troca } from '../types'
import LoadingState from '../components/LoadingState'
import { formatDatePtBR } from '../utils/iosHelpers'

function formatBRL(v: number) {
  return (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

type TipoEvento = 'SERVICO' | 'COMPRA' | 'COMBUSTIVEL' | 'DOCUMENTO'

interface EventoTimeline {
  key: string
  tipo: TipoEvento
  data: string
  titulo: string
  subtitulo: string
  km?: number | null
  local?: string | null
  detalheExtra?: string | null
  valorTotal: number
}

const BADGE_STYLE: Record<TipoEvento, { emoji: string; label: string; cls: string }> = {
  SERVICO: {
    emoji: '🔧',
    label: 'Serviço',
    cls: 'bg-pink-900/30 text-pink-300 border-pink-700/30',
  },
  COMPRA: {
    emoji: '🛒',
    label: 'Compra',
    cls: 'bg-purple-900/30 text-purple-300 border-purple-700/30',
  },
  COMBUSTIVEL: {
    emoji: '⛽',
    label: 'Combustível',
    cls: 'bg-orange-900/30 text-orange-300 border-orange-700/30',
  },
  DOCUMENTO: {
    emoji: '📄',
    label: 'Documento',
    cls: 'bg-indigo-900/30 text-indigo-300 border-indigo-700/30',
  },
}

export default function Timeline() {
  const [trocas, setTrocas] = useState<Troca[]>([])
  const [combustivel, setCombustivel] = useState<CombustivelResumo | null>(null)
  const [documentos, setDocumentos] = useState<DocumentosResponse | null>(null)
  const [filtro, setFiltro] = useState<'TODOS' | TipoEvento>('TODOS')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      api.getTrocas(),
      api.getCombustivel().catch(() => null),
      api.getDocumentos().catch(() => null),
    ]).then(([t, cb, doc]) => {
      setTrocas(t as Troca[])
      setCombustivel(cb as CombustivelResumo | null)
      setDocumentos(doc as DocumentosResponse | null)
      setLoading(false)
    })
  }, [])

  const eventos = useMemo(() => {
    const lista: EventoTimeline[] = []

    for (const t of trocas) {
      lista.push({
        key: `troca-${t.id}`,
        tipo: t.tipo === 'COMPRA' ? 'COMPRA' : 'SERVICO',
        data: t.dataTroca,
        titulo: t.pecaNome,
        subtitulo: t.categoriaNome,
        km: t.km,
        local: t.fornecedor,
        detalheExtra: t.observacoes || null,
        valorTotal: (t.valor || 0) + (t.maoDeObra || 0),
      })
    }

    for (const a of combustivel?.abastecimentos || []) {
      const partes: string[] = []
      if (a.litros) partes.push(`${Number(a.litros).toFixed(2)} L`)
      if (a.kmPorLitro) partes.push(`${Number(a.kmPorLitro).toFixed(2)} km/L`)
      lista.push({
        key: `abast-${a.id}`,
        tipo: 'COMBUSTIVEL',
        data: a.data,
        titulo: `Abastecimento · ${a.tipoCombustivel || 'Gasolina'}`,
        subtitulo: partes.join(' · ') || 'Combustível',
        km: a.km,
        local: a.posto || null,
        detalheExtra: a.observacoes || null,
        valorTotal: a.valorTotal || 0,
      })
    }

    for (const d of documentos?.itens || []) {
      const dataRef = d.dataPagamento || d.dataVencimento
      const parc = d.totalParcelas > 1 ? ` (${d.parcelaAtual}/${d.totalParcelas})` : ''
      lista.push({
        key: `doc-${d.id}`,
        tipo: 'DOCUMENTO',
        data: dataRef,
        titulo: `${d.descricao}${parc}`,
        subtitulo: `${d.categoria} · ${d.status === 'PAGO' ? 'Pago' : 'Pendente'}`,
        detalheExtra: d.observacoes || null,
        valorTotal: d.valor || 0,
      })
    }

    const filtrados = filtro === 'TODOS' ? lista : lista.filter((e) => e.tipo === filtro)
    filtrados.sort((a, b) => b.data.localeCompare(a.data))
    return filtrados
  }, [trocas, combustivel, documentos, filtro])

  const grupos = useMemo(() => {
    const map = new Map<string, EventoTimeline[]>()
    for (const ev of eventos) {
      const chave = ev.data.slice(0, 7)
      if (!map.has(chave)) map.set(chave, [])
      map.get(chave)!.push(ev)
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }, [eventos])

  if (loading) {
    return (
      <LoadingState
        message="Carregando linha do tempo..."
        subMessage="Unificando manutenções, compras, abastecimentos e documentos"
      />
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Linha do Tempo</h1>
          <p className="text-gray-500 text-sm mt-1">
            Histórico cronológico completo do veículo (serviços, compras, combustível e documentos).
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'TODOS', label: 'Todos' },
              { id: 'SERVICO', label: '🔧 Serviços' },
              { id: 'COMPRA', label: '🛒 Compras' },
              { id: 'COMBUSTIVEL', label: '⛽ Combustível' },
              { id: 'DOCUMENTO', label: '📄 Documentos' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltro(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                filtro === f.id
                  ? 'bg-purple-600 text-white border-purple-500'
                  : 'bg-[#16162a] text-gray-400 border-purple-900/30 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {eventos.length === 0 ? (
        <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-12 text-center">
          <p className="text-4xl mb-3">📅</p>
          <p className="text-gray-400">Nenhum registro encontrado para este filtro.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {grupos.map(([chave, itens]) => {
            const [ano, mesStr] = chave.split('-')
            const mes = MESES[Number(mesStr) - 1] || mesStr
            const totalMes = itens.reduce((s, e) => s + e.valorTotal, 0)

            return (
              <div key={chave}>
                <div className="flex items-baseline justify-between mb-3 pb-2 border-b border-purple-900/30">
                  <h2 className="text-lg font-semibold text-white">
                    {mes} <span className="text-purple-400">{ano}</span>
                  </h2>
                  <div className="text-xs text-gray-500">
                    {itens.length} {itens.length === 1 ? 'evento' : 'eventos'} ·{' '}
                    <span className="text-purple-400 font-semibold">{formatBRL(totalMes)}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  {itens.map((ev) => {
                    const st = BADGE_STYLE[ev.tipo]
                    return (
                      <div
                        key={ev.key}
                        className="bg-[#16162a] border border-purple-900/30 rounded-xl px-4 sm:px-5 py-3.5 flex items-start gap-3"
                      >
                        <span className="text-xl mt-0.5">{st.emoji}</span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-white font-medium text-sm">{ev.titulo}</p>
                            <span className={`text-[11px] px-2 py-0.5 rounded-full border ${st.cls}`}>
                              {st.label}
                            </span>
                            <span className="text-[11px] bg-gray-800/80 text-gray-400 px-2 py-0.5 rounded-full">
                              {ev.subtitulo}
                            </span>
                          </div>
                          <div className="text-xs text-gray-500 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>{formatDatePtBR(ev.data)}</span>
                            {ev.km != null && <span>{ev.km.toLocaleString('pt-BR')} km</span>}
                            {ev.local && <span>📍 {ev.local}</span>}
                            {ev.detalheExtra && (
                              <span className="text-gray-400 truncate max-w-xs">
                                {ev.detalheExtra}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="text-purple-300 font-semibold text-sm whitespace-nowrap">
                          {formatBRL(ev.valorTotal)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
