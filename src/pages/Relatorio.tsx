import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type {
  AlertaManutencao,
  CombustivelResumo,
  DocumentosResponse,
  DossieShareInfo,
  HodometroResumo,
  Troca,
} from '../types'
import LoadingState from '../components/LoadingState'
import { downloadAuthenticatedFile, formatDatePtBR } from '../utils/iosHelpers'

function formatBRL(v: number) {
  return (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

interface CarroInfo {
  id: number
  modelo: string
  ano: number
  motor: string
  versao: string
  placa: string
  cor: string
  kmAtual: number
  observacoes?: string
}

export default function Relatorio() {
  const [carro, setCarro] = useState<CarroInfo | null>(null)
  const [trocas, setTrocas] = useState<Troca[]>([])
  const [hodometro, setHodometro] = useState<HodometroResumo | null>(null)
  const [combustivel, setCombustivel] = useState<CombustivelResumo | null>(null)
  const [alertas, setAlertas] = useState<AlertaManutencao[]>([])
  const [documentos, setDocumentos] = useState<DocumentosResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [importing, setImporting] = useState(false)
  const [importMsg, setImportMsg] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Estado do Modal de Link Compartilhável
  const [shareOpen, setShareOpen] = useState(false)
  const [shareInfo, setShareInfo] = useState<DossieShareInfo | null>(null)
  const [shareLoading, setShareLoading] = useState(false)
  const [ocultarValores, setOcultarValores] = useState(true)
  const [diasValidade, setDiasValidade] = useState<string>('') // '' = sem expiração
  const [copied, setCopied] = useState(false)

  const carregarDados = () => {
    setLoading(true)
    Promise.all([
      api.getCarro(),
      api.getTrocas(),
      api.getHodometro(),
      api.getCombustivel(),
      api.getAlertasManutencao(),
      api.getDocumentos().catch(() => null),
    ]).then(([c, t, h, cb, al, doc]) => {
      setCarro(c as CarroInfo)
      setTrocas(t as Troca[])
      setHodometro(h as HodometroResumo)
      setCombustivel(cb as CombustivelResumo)
      setAlertas(al as AlertaManutencao[])
      setDocumentos(doc as DocumentosResponse | null)
      setLoading(false)
    })
  }

  useEffect(() => {
    carregarDados()
  }, [])

  async function abrirModalCompartilhar() {
    setShareOpen(true)
    setShareLoading(true)
    setCopied(false)
    try {
      const info = (await api.getDossieShare()) as DossieShareInfo
      setShareInfo(info)
      if (info.ativo) {
        setOcultarValores(Boolean(info.ocultarValores))
      }
    } catch {
      setShareInfo({ ativo: false })
    } finally {
      setShareLoading(false)
    }
  }

  async function salvarOuGerarLink(regenerarToken = false) {
    setShareLoading(true)
    setCopied(false)
    try {
      const info = (await api.saveDossieShare({
        ocultarValores,
        diasValidade: diasValidade ? Number(diasValidade) : null,
        regenerarToken,
      })) as DossieShareInfo
      setShareInfo(info)
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Erro ao gerar link do dossiê.')
    } finally {
      setShareLoading(false)
    }
  }

  async function revogarLink() {
    if (!confirm('Revogar o link atual? Quem tiver o link antigo não conseguirá mais abrir o dossiê.'))
      return
    setShareLoading(true)
    try {
      await api.revokeDossieShare()
      setShareInfo({ ativo: false })
    } finally {
      setShareLoading(false)
    }
  }

  const shareUrl =
    shareInfo?.ativo && shareInfo.token
      ? `${window.location.origin}/dossie/${shareInfo.token}`
      : ''

  async function copiarLink() {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      prompt('Copie o link do dossiê:', shareUrl)
    }
  }

  async function compartilharNativoOuWhatsapp() {
    if (!shareUrl) return
    const titulo = `Dossiê Veicular — ${carro?.modelo || 'Veículo'} ${carro?.ano || ''}`.trim()
    const texto = `Confira o histórico de manutenção do ${carro?.modelo || 'veículo'} no Capi Garage:`
    if (navigator.share) {
      try {
        await navigator.share({ title: titulo, text: texto, url: shareUrl })
        return
      } catch {
        // usuário cancelou share nativo
      }
    }
    window.open(
      `https://wa.me/?text=${encodeURIComponent(`${texto}\n${shareUrl}`)}`,
      '_blank',
      'noopener,noreferrer'
    )
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setImporting(true)
    setImportMsg(null)
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const res = (await api.importBackupJson(parsed)) as {
        importados?: {
          trocas: number
          abastecimentos: number
          leiturasKm: number
          problemas: number
          documentos?: number
        }
      }
      const imp = res.importados
      setImportMsg(
        imp
          ? `Backup importado com sucesso! (+${imp.trocas} trocas, +${imp.abastecimentos} abastecimentos, +${imp.leiturasKm} leituras KM, +${imp.problemas} problemas, +${imp.documentos ?? 0} documentos)`
          : 'Backup importado com sucesso!'
      )
      carregarDados()
    } catch {
      setImportMsg('Erro ao importar arquivo JSON. Verifique se é um backup válido do Capi Garage.')
    } finally {
      setImporting(false)
      e.target.value = ''
    }
  }

  if (loading) {
    return (
      <LoadingState
        message="Gerando dossiê do veículo..."
        subMessage="Consolidando histórico completo, investimentos, serviços, documentos e alertas"
      />
    )
  }

  const totalCompras = trocas
    .filter((t) => t.tipo === 'COMPRA')
    .reduce((s, t) => s + (t.valor || 0), 0)
  const totalServicos = trocas
    .filter((t) => t.tipo === 'SERVICO')
    .reduce((s, t) => s + (t.valor || 0) + (t.maoDeObra || 0), 0)
  const totalCombustivel = combustivel ? Number(combustivel.gastoTotal) : 0
  const totalDocumentos = documentos?.resumo?.totalGeral ?? 0
  const totalGeral = totalCompras + totalServicos + totalCombustivel + totalDocumentos

  const atrasadas = alertas.filter((a) => a.status === 'ATRASADO')
  const proximas = alertas.filter((a) => a.status === 'PROXIMO')

  const porCat = trocas.reduce<Record<string, number>>((acc, t) => {
    const cat = t.categoriaNome
    acc[cat] = (acc[cat] || 0) + (t.valor || 0) + (t.maoDeObra || 0)
    return acc
  }, {})
  const topCats = Object.entries(porCat)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)

  const hoje = new Date().toLocaleDateString('pt-BR')

  return (
    <>
      {/* Estilos de impressão */}
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; color: black !important; }
          .print-section { break-inside: avoid; }
          .print-page-break { break-before: page; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      {/* Botões de ação — não aparecem no print */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Dossiê do veículo</h1>
          <p className="text-gray-500 text-sm mt-1">
            Resumo completo para impressão, backup ou link para mecânico/comprador.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportFile}
          />
          <button
            type="button"
            onClick={abrirModalCompartilhar}
            className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-lg text-sm font-semibold shadow-md shadow-purple-950/40 transition-all"
          >
            🔗 Compartilhar Link
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 bg-[#16162a] border border-emerald-700/40 text-emerald-300 hover:text-white hover:border-emerald-500 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
            title="Importar arquivo backup_manutencao.json"
          >
            {importing ? '⏳ Importando...' : '⬆ Importar JSON'}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/api/export/csv${carro?.id ? `?carroId=${carro.id}` : ''}`,
                'historico_manutencao.csv'
              ).catch((err) =>
                alert(err instanceof Error ? err.message : 'Erro ao exportar CSV.')
              )
            }
            className="px-3.5 py-2 bg-[#16162a] border border-purple-900/30 text-gray-300 hover:text-white rounded-lg text-sm font-medium transition-colors"
          >
            ⬇ CSV
          </button>
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/api/export/json${carro?.id ? `?carroId=${carro.id}` : ''}`,
                'backup_manutencao.json'
              ).catch((err) =>
                alert(err instanceof Error ? err.message : 'Erro ao exportar JSON.')
              )
            }
            className="px-3.5 py-2 bg-[#16162a] border border-purple-900/30 text-gray-300 hover:text-white rounded-lg text-sm font-medium transition-colors"
          >
            ⬇ JSON
          </button>
          <button
            onClick={() => window.print()}
            className="px-4 py-2 bg-[#16162a] border border-purple-700/40 hover:border-purple-500 text-purple-200 hover:text-white rounded-lg text-sm font-medium transition-colors"
          >
            🖨 Imprimir
          </button>
        </div>
      </div>

      {importMsg && (
        <div className="no-print mb-6 px-4 py-3 rounded-xl bg-purple-950/40 border border-purple-500/40 text-purple-200 text-sm flex items-center justify-between">
          <span>{importMsg}</span>
          <button
            onClick={() => setImportMsg(null)}
            className="text-gray-400 hover:text-white ml-3"
          >
            ✕
          </button>
        </div>
      )}

      {/* Modal de Link Compartilhável */}
      {shareOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShareOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#131322] border border-purple-800/50 rounded-2xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-purple-900/30 pb-3">
              <div>
                <h2 className="text-base font-bold text-white">
                  🔗 Link Público do Dossiê
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Envie para seu mecânico ou comprador (somente-leitura, sem precisar de login).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                className="text-gray-500 hover:text-white p-1"
              >
                ✕
              </button>
            </div>

            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#0c0c17] border border-purple-900/30 cursor-pointer">
              <input
                type="checkbox"
                checked={ocultarValores}
                onChange={(e) => setOcultarValores(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-purple-500 rounded"
              />
              <div className="text-xs">
                <p className="font-semibold text-white">
                  🔒 Ocultar todos os valores em R$
                </p>
                <p className="text-gray-400 mt-0.5">
                  Exibe apenas especificações, datas, peças trocadas, oficinas, KM e revisões em dia.
                </p>
              </div>
            </label>

            <div>
              <label className="block text-xs text-gray-400 mb-1">Validade do link</label>
              <select
                value={diasValidade}
                onChange={(e) => setDiasValidade(e.target.value)}
                className="w-full bg-[#0c0c17] border border-purple-900/40 text-white rounded-xl px-3 py-2 text-sm"
              >
                <option value="">Ativo até eu revogar</option>
                <option value="7">Expirar em 7 dias</option>
                <option value="30">Expirar em 30 dias</option>
              </select>
            </div>

            {shareInfo?.ativo && shareUrl ? (
              <div className="space-y-3 pt-1">
                <div className="p-3 rounded-xl bg-[#0a0a12] border border-emerald-700/40 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-emerald-300 font-semibold">● Link ativo</span>
                    <span className="text-gray-400">
                      👁️ {shareInfo.acessos ?? 0}{' '}
                      {shareInfo.acessos === 1 ? 'visualização' : 'visualizações'}
                    </span>
                  </div>
                  <p className="text-xs text-purple-200 break-all font-mono select-all">
                    {shareUrl}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={copiarLink}
                    className="py-2.5 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors"
                  >
                    {copied ? '✓ Link Copiado!' : '📋 Copiar Link'}
                  </button>
                  <button
                    type="button"
                    onClick={compartilharNativoOuWhatsapp}
                    className="py-2.5 px-3 rounded-xl bg-emerald-600/80 hover:bg-emerald-600 text-white text-xs font-semibold transition-colors"
                  >
                    📲 WhatsApp / Enviar
                  </button>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-purple-900/30 text-xs">
                  <button
                    type="button"
                    disabled={shareLoading}
                    onClick={() => salvarOuGerarLink(false)}
                    className="text-purple-300 hover:text-white font-medium"
                  >
                    💾 Salvar opções acima
                  </button>
                  <button
                    type="button"
                    disabled={shareLoading}
                    onClick={revogarLink}
                    className="text-red-400 hover:text-red-300 font-medium"
                  >
                    🚫 Revogar link
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={shareLoading}
                onClick={() => salvarOuGerarLink(true)}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 text-white text-sm font-semibold transition-all"
              >
                {shareLoading ? 'Gerando...' : '🔗 Gerar Link Compartilhável'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Conteúdo do relatório */}
      <div className="space-y-6 text-gray-200">
        {/* Cabeçalho */}
        <div className="print-section bg-gradient-to-br from-purple-900/30 to-[#16162a] border border-purple-700/40 rounded-xl p-6">
          <div className="flex flex-col sm:flex-row items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-white">
                {carro?.modelo} {carro?.ano}
              </h2>
              <p className="text-purple-400 text-sm mt-0.5">
                {carro?.motor} — {carro?.versao}
              </p>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                {carro?.placa && (
                  <span className="text-gray-400">
                    Placa: <strong className="text-white">{carro.placa}</strong>
                  </span>
                )}
                {carro?.cor && (
                  <span className="text-gray-400">
                    Cor: <strong className="text-white">{carro.cor}</strong>
                  </span>
                )}
                <span className="text-gray-400">
                  KM atual:{' '}
                  <strong className="text-white">
                    {carro?.kmAtual?.toLocaleString('pt-BR')} km
                  </strong>
                </span>
              </div>
              {carro?.observacoes && (
                <p className="text-sm text-gray-500 mt-2">{carro.observacoes}</p>
              )}
            </div>
            <p className="text-xs text-gray-600 no-print">Emitido em {hoje}</p>
          </div>
        </div>

        {/* Resumo financeiro */}
        <div className="print-section">
          <h3 className="text-xs font-semibold text-purple-400 uppercase tracking-wider mb-3">
            Resumo financeiro
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-4 col-span-2 sm:col-span-1">
              <p className="text-xs text-gray-500">Total geral</p>
              <p className="text-xl font-bold text-purple-300 mt-1">{formatBRL(totalGeral)}</p>
            </div>
            <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-4">
              <p className="text-xs text-gray-500">Compras</p>
              <p className="text-xl font-bold text-blue-300 mt-1">{formatBRL(totalCompras)}</p>
            </div>
            <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-4">
              <p className="text-xs text-gray-500">Serviços</p>
              <p className="text-xl font-bold text-amber-300 mt-1">
                {formatBRL(totalServicos)}
              </p>
            </div>
            <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-4">
              <p className="text-xs text-gray-500">Combustível</p>
              <p className="text-xl font-bold text-cyan-300 mt-1">
                {formatBRL(totalCombustivel)}
              </p>
            </div>
            <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-4">
              <p className="text-xs text-gray-500">IPVA &amp; Docs</p>
              <p className="text-xl font-bold text-indigo-300 mt-1">
                {formatBRL(totalDocumentos)}
              </p>
            </div>
          </div>
        </div>

        {/* Top categorias + Uso */}
        <div className="print-section grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-purple-400 uppercase tracking-wider mb-3">
              Top categorias (peças + serviços)
            </h3>
            <div className="space-y-2">
              {topCats.map(([cat, total]) => (
                <div key={cat} className="flex justify-between text-sm">
                  <span className="text-gray-300">{cat}</span>
                  <span className="text-white font-medium">{formatBRL(total)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-[#16162a] border border-purple-900/30 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-purple-400 uppercase tracking-wider mb-3">
              Uso e combustível
            </h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-400">KM atual</span>
                <span className="text-white">{carro?.kmAtual?.toLocaleString('pt-BR')} km</span>
              </div>
              {hodometro?.kmPorMesMedio != null && (
                <div className="flex justify-between">
                  <span className="text-gray-400">Ritmo médio</span>
                  <span className="text-white">
                    {Math.round(hodometro.kmPorMesMedio).toLocaleString('pt-BR')} km/mês
                  </span>
                </div>
              )}
              {combustivel?.consumoMedio != null && combustivel.consumoMedio > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-400">Consumo médio</span>
                  <span className="text-white">
                    {Number(combustivel.consumoMedio).toFixed(2)} km/L
                  </span>
                </div>
              )}
              {combustivel?.totalLitros != null && (
                <div className="flex justify-between">
                  <span className="text-gray-400">Litros abastecidos</span>
                  <span className="text-white">
                    {Number(combustivel.totalLitros).toFixed(1)} L
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-400">Abastecimentos</span>
                <span className="text-white">{combustivel?.abastecimentos.length ?? 0}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Documentos & Custos Fixos */}
        {(documentos?.itens?.length ?? 0) > 0 && (
          <div className="print-section bg-[#16162a] border border-purple-900/30 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-purple-400 uppercase tracking-wider mb-3">
              Documentos &amp; Custos Fixos ({documentos!.itens.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {documentos!.itens.slice(0, 12).map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-[#0d0d1a] border border-purple-900/20"
                >
                  <div className="min-w-0">
                    <span className="text-gray-200 font-medium">
                      {d.descricao}
                      {d.totalParcelas > 1 ? ` (${d.parcelaAtual}/${d.totalParcelas})` : ''}
                    </span>
                    <span className="text-gray-500 ml-2">
                      Venc. {formatDatePtBR(d.dataVencimento)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-white font-semibold">{formatBRL(d.valor)}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        d.status === 'PAGO'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {d.status === 'PAGO' ? 'Pago' : 'Pendente'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Manutenções atrasadas / próximas */}
        {(atrasadas.length > 0 || proximas.length > 0) && (
          <div className="print-section bg-[#16162a] border border-red-900/30 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-red-400 uppercase tracking-wider mb-3">
              Manutenções atrasadas / próximas
            </h3>
            <div className="space-y-1">
              {[...atrasadas, ...proximas].map((a) => (
                <div
                  key={a.pecaId}
                  className="flex items-center justify-between text-sm py-1 border-b border-purple-900/10 last:border-0"
                >
                  <div>
                    <span
                      className={`text-xs border px-1.5 py-0.5 rounded mr-2 ${
                        a.status === 'ATRASADO'
                          ? 'bg-red-900/30 text-red-300 border-red-700/40'
                          : 'bg-amber-900/30 text-amber-300 border-amber-700/40'
                      }`}
                    >
                      {a.status === 'ATRASADO' ? 'Atrasado' : 'Próximo'}
                    </span>
                    <span className="text-gray-200">{a.pecaNome}</span>
                    <span className="text-gray-500 ml-2">({a.categoriaNome})</span>
                  </div>
                  <div className="text-xs text-gray-500 text-right">
                    {a.diasParaProximo != null && (
                      <span>
                        {a.diasParaProximo < 0
                          ? `${Math.abs(a.diasParaProximo)}d atrás`
                          : `em ${a.diasParaProximo}d`}
                      </span>
                    )}
                    {a.kmParaProximo != null && (
                      <span className="ml-2">
                        {a.kmParaProximo < 0
                          ? `${Math.abs(a.kmParaProximo).toLocaleString('pt-BR')}km excedido`
                          : `${a.kmParaProximo.toLocaleString('pt-BR')}km restante`}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Histórico completo */}
        <div className="print-section">
          <h3 className="text-xs font-semibold text-purple-400 uppercase tracking-wider mb-3">
            Histórico completo — {trocas.length}{' '}
            {trocas.length === 1 ? 'registro' : 'registros'}
          </h3>
          <div className="bg-[#16162a] border border-purple-900/30 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-purple-900/30 text-xs uppercase tracking-wider">
                    <th className="px-4 py-3">Data</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Peça</th>
                    <th className="px-4 py-3">Categoria</th>
                    <th className="px-4 py-3 text-right">KM</th>
                    <th className="px-4 py-3 text-right">Peça R$</th>
                    <th className="px-4 py-3 text-right">M.O. R$</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3">Fornecedor</th>
                  </tr>
                </thead>
                <tbody>
                  {trocas.map((t) => {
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
                        <td className="px-4 py-2.5 text-gray-200">{t.pecaNome}</td>
                        <td className="px-4 py-2.5 text-gray-500">{t.categoriaNome}</td>
                        <td className="px-4 py-2.5 text-right text-gray-400">
                          {t.km?.toLocaleString('pt-BR') ?? '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right text-gray-300">
                          {formatBRL(t.valor || 0)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-gray-400">
                          {t.maoDeObra ? formatBRL(t.maoDeObra) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right text-white font-medium">
                          {formatBRL(total)}
                        </td>
                        <td className="px-4 py-2.5 text-gray-500 text-xs">
                          {t.fornecedor ?? '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-purple-900/30 text-sm font-semibold">
                    <td colSpan={7} className="px-4 py-3 text-gray-400">
                      Total (peças + serviços)
                    </td>
                    <td className="px-4 py-3 text-right text-purple-300">
                      {formatBRL(totalCompras + totalServicos)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>

        {/* Rodapé */}
        <div className="text-center text-xs text-gray-600 py-4">Capi Garage — emitido em {hoje}</div>
      </div>
    </>
  )
}
