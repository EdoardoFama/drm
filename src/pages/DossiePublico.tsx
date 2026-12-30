import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api/client'
import DelReyIcon from '../components/DelReyIcon'
import LoadingState from '../components/LoadingState'
import type { DossiePublicoData } from '../types'
import { formatDatePtBR } from '../utils/iosHelpers'

function formatBRL(v: number | null | undefined) {
  return (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export default function DossiePublico() {
  const { token } = useParams<{ token: string }>()
  const [data, setData] = useState<DossiePublicoData | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!token) {
      setErro('Link inválido.')
      setLoading(false)
      return
    }
    api
      .getPublicDossie(token)
      .then((res) => setData(res as DossiePublicoData))
      .catch((err) =>
        setErro(
          err instanceof Error
            ? err.message
            : 'Este link de dossiê não existe, foi revogado ou expirou.'
        )
      )
      .finally(() => setLoading(false))
  }, [token])

  if (loading) {
    return (
      <div className="min-h-dvh-safe bg-[#0a0a12] flex items-center justify-center p-4">
        <LoadingState
          message="Carregando Dossiê do Veículo..."
          subMessage="Consultando histórico verificado no Capi Garage"
        />
      </div>
    )
  }

  if (erro || !data) {
    return (
      <div className="min-h-dvh-safe bg-[#0a0a12] text-gray-200 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-[#131322] border border-red-800/40 rounded-2xl p-8 text-center space-y-3">
          <p className="text-4xl">🔒</p>
          <h1 className="text-lg font-bold text-white">Dossiê indisponível</h1>
          <p className="text-sm text-gray-400">
            {erro || 'Este link foi revogado pelo proprietário ou expirou.'}
          </p>
        </div>
      </div>
    )
  }

  const { carro, metricas, financeiro, ocultarValores, revisoesPreventivas, documentos, historico } =
    data
  const isMoto =
    carro.tipoVeiculo === 'MOTO' ||
    carro.modelo.toLowerCase().includes('moto') ||
    carro.modelo.toLowerCase().includes('suzuki')
  const emitidoEm = formatDatePtBR(data.geradoEm.slice(0, 10))

  return (
    <div className="min-h-dvh-safe bg-[#0a0a12] text-gray-100 pt-safe pb-safe-4">
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; color: black !important; }
          .print-section { break-inside: avoid; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      {/* Topbar Pública */}
      <header className="no-print border-b border-purple-900/30 bg-[#0c0c17]/95 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/icons/icon-192.png?v=3"
              alt="Capi Garage"
              className="w-8 h-8 rounded-xl border border-purple-500/40 object-cover"
            />
            <div>
              <span className="font-extrabold text-white text-sm tracking-wide">
                Capi <span className="text-purple-400">Garage</span>
              </span>
              <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold">
                ✓ Dossiê Somente-Leitura
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors"
          >
            🖨 Imprimir / PDF
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Identificação do Veículo */}
        <section className="print-section bg-gradient-to-br from-purple-900/30 to-[#16162a] border border-purple-700/40 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row gap-5 items-center sm:items-start">
          <div className="w-full sm:w-44 h-36 rounded-xl bg-[#0d0d1a] border border-purple-900/40 overflow-hidden flex items-center justify-center shrink-0">
            {carro.fotoUrl ? (
              <img
                src={carro.fotoUrl}
                alt={carro.modelo}
                className="w-full h-full object-cover"
              />
            ) : isMoto ? (
              <span className="text-5xl opacity-70">🏍️</span>
            ) : (
              <DelReyIcon className="h-16 w-auto opacity-60" />
            )}
          </div>

          <div className="flex-1 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold text-white">
                {carro.modelo} {carro.ano}
              </h1>
              {ocultarValores && (
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-purple-950/80 border border-purple-700/40 text-purple-300">
                  Histórico Técnico
                </span>
              )}
            </div>
            {(carro.motor || carro.versao) && (
              <p className="text-purple-300 text-sm mt-1">
                {[carro.motor, carro.versao].filter(Boolean).join(' — ')}
              </p>
            )}

            <div className="mt-3 flex flex-wrap justify-center sm:justify-start gap-x-5 gap-y-1.5 text-xs sm:text-sm text-gray-300">
              <span>
                Hodômetro:{' '}
                <strong className="text-white">
                  {carro.kmAtual.toLocaleString('pt-BR')} km
                </strong>
              </span>
              {carro.cor && (
                <span>
                  Cor: <strong className="text-white">{carro.cor}</strong>
                </span>
              )}
              {carro.placa && (
                <span>
                  Placa: <strong className="text-white">{carro.placa}</strong>
                </span>
              )}
              {metricas.consumoMedio > 0 && (
                <span>
                  Consumo médio:{' '}
                  <strong className="text-emerald-300">
                    {metricas.consumoMedio.toFixed(2)} km/L
                  </strong>
                </span>
              )}
            </div>

            {carro.observacoes && (
              <p className="text-xs text-gray-400 mt-2.5">{carro.observacoes}</p>
            )}
          </div>
        </section>

        {/* Resumo Financeiro (exibido apenas se o dono permitiu) */}
        {!ocultarValores && financeiro && (
          <section className="print-section">
            <h2 className="text-xs font-semibold text-purple-400 uppercase tracking-wider mb-3">
              Investimento Registrado
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="bg-[#16162a] border border-purple-700/40 rounded-xl p-4">
                <p className="text-xs text-gray-400">Total Geral</p>
                <p className="text-lg font-bold text-purple-300 mt-1">
                  {formatBRL(financeiro.totalGeral)}
                </p>
              </div>
              <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-4">
                <p className="text-xs text-gray-400">Peças / Compras</p>
                <p className="text-lg font-bold text-blue-300 mt-1">
                  {formatBRL(financeiro.totalCompras)}
                </p>
              </div>
              <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-4">
                <p className="text-xs text-gray-400">Serviços / M.O.</p>
                <p className="text-lg font-bold text-amber-300 mt-1">
                  {formatBRL(financeiro.totalServicos)}
                </p>
              </div>
              <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-4">
                <p className="text-xs text-gray-400">Combustível</p>
                <p className="text-lg font-bold text-cyan-300 mt-1">
                  {formatBRL(financeiro.totalCombustivel)}
                </p>
              </div>
              <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-4 col-span-2 sm:col-span-1">
                <p className="text-xs text-gray-400">IPVA &amp; Docs</p>
                <p className="text-lg font-bold text-indigo-300 mt-1">
                  {formatBRL(financeiro.totalDocumentos)}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Status das Revisões Preventivas */}
        {revisoesPreventivas.length > 0 && (
          <section className="print-section bg-[#16162a] border border-purple-900/30 rounded-2xl p-5">
            <h2 className="text-xs font-semibold text-purple-400 uppercase tracking-wider mb-3">
              Itens de Revisão Preventiva Monitorados
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {revisoesPreventivas.map((r, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#0d0d1a] border border-purple-900/20 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-white font-medium truncate">{r.pecaNome}</p>
                    <p className="text-gray-500">
                      Última: {formatDatePtBR(r.ultimaTroca)}
                      {r.ultimoKm != null ? ` · ${r.ultimoKm.toLocaleString('pt-BR')} km` : ''}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-semibold shrink-0 ${
                      r.status === 'OK'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : r.status === 'PROXIMO'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-red-500/15 text-red-300'
                    }`}
                  >
                    {r.status === 'OK' ? '✓ Em dia' : r.status === 'PROXIMO' ? 'Próximo' : 'Vencido'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Documentação & IPVA */}
        {documentos.length > 0 && (
          <section className="print-section bg-[#16162a] border border-purple-900/30 rounded-2xl p-5">
            <h2 className="text-xs font-semibold text-purple-400 uppercase tracking-wider mb-3">
              Documentação &amp; Custos Fixos
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {documentos.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#0d0d1a] border border-purple-900/20 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-white font-medium truncate">
                      {d.descricao}
                      {d.totalParcelas > 1 ? ` (${d.parcelaAtual}/${d.totalParcelas})` : ''}
                    </p>
                    <p className="text-gray-500">
                      {d.categoria} · Venc. {formatDatePtBR(d.dataVencimento)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!ocultarValores && d.valor != null && (
                      <span className="text-gray-300 font-semibold">{formatBRL(d.valor)}</span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        d.status === 'PAGO'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {d.status === 'PAGO' ? '✓ Pago' : 'Pendente'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Histórico Completo de Manutenções */}
        <section className="print-section">
          <h2 className="text-xs font-semibold text-purple-400 uppercase tracking-wider mb-3">
            Histórico de Manutenções e Peças — {historico.length}{' '}
            {historico.length === 1 ? 'registro' : 'registros'}
          </h2>
          <div className="bg-[#16162a] border border-purple-900/30 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-purple-900/30 text-xs uppercase tracking-wider">
                    <th className="px-4 py-3">Data</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Peça / Serviço</th>
                    <th className="px-4 py-3">Categoria</th>
                    <th className="px-4 py-3 text-right">KM</th>
                    {!ocultarValores && (
                      <>
                        <th className="px-4 py-3 text-right">Peça</th>
                        <th className="px-4 py-3 text-right">M.O.</th>
                        <th className="px-4 py-3 text-right">Total</th>
                      </>
                    )}
                    <th className="px-4 py-3">Oficina / Fornecedor</th>
                  </tr>
                </thead>
                <tbody>
                  {historico.map((t) => {
                    const total = (t.valor || 0) + (t.maoDeObra || 0)
                    return (
                      <tr
                        key={t.id}
                        className="border-b border-purple-900/10 last:border-0 hover:bg-purple-900/5"
                      >
                        <td className="px-4 py-2.5 text-gray-400 whitespace-nowrap">
                          {formatDatePtBR(t.dataTroca)}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`text-xs px-1.5 py-0.5 rounded ${
                              t.tipo === 'COMPRA'
                                ? 'bg-blue-900/30 text-blue-300'
                                : 'bg-amber-900/30 text-amber-300'
                            }`}
                          >
                            {t.tipo === 'COMPRA' ? 'Compra' : 'Serviço'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-gray-200">
                          <div>{t.pecaNome}</div>
                          {t.observacoes && (
                            <div className="text-xs text-gray-500 mt-0.5">{t.observacoes}</div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-gray-500 text-xs">{t.categoriaNome}</td>
                        <td className="px-4 py-2.5 text-right text-gray-300 whitespace-nowrap">
                          {t.km != null ? `${t.km.toLocaleString('pt-BR')} km` : '—'}
                        </td>
                        {!ocultarValores && (
                          <>
                            <td className="px-4 py-2.5 text-right text-gray-300 whitespace-nowrap">
                              {formatBRL(t.valor)}
                            </td>
                            <td className="px-4 py-2.5 text-right text-gray-400 whitespace-nowrap">
                              {t.maoDeObra ? formatBRL(t.maoDeObra) : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right text-white font-medium whitespace-nowrap">
                              {formatBRL(total)}
                            </td>
                          </>
                        )}
                        <td className="px-4 py-2.5 text-gray-400 text-xs">
                          {t.fornecedor || '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <footer className="text-center text-xs text-gray-600 pt-4">
          Capi Garage · Gestão e Manutenção Veicular — Dossiê emitido em {emitidoEm}
        </footer>
      </main>
    </div>
  )
}
