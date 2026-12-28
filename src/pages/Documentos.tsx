import { useEffect, useState } from 'react'
import { api } from '../api/client'
import LoadingState from '../components/LoadingState'
import type { DocumentoFixo, DocumentosResponse } from '../types'
import { formatDatePtBR, todayLocalISO } from '../utils/iosHelpers'

function formatBRL(v: number) {
  return (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

const CATEGORIAS = [
  { value: 'IPVA', label: 'IPVA', emoji: '🏛️' },
  { value: 'LICENCIAMENTO', label: 'Licenciamento / CRLV', emoji: '📄' },
  { value: 'SEGURO', label: 'Seguro', emoji: '🛡️' },
  { value: 'VISTORIA', label: 'Vistoria / Inspeção', emoji: '🔍' },
  { value: 'MULTA', label: 'Multa / Pedágio', emoji: '⚠️' },
  { value: 'OUTROS', label: 'Outros Custos Fixos', emoji: '📌' },
]

const SITUACAO_STYLE: Record<
  DocumentoFixo['situacao'],
  { badge: string; label: string; border: string }
> = {
  ATRASADO: {
    badge: 'bg-red-500/20 text-red-300 border-red-500/40',
    label: '🚨 Vencido',
    border: 'border-red-700/50',
  },
  PROXIMO: {
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    label: '⚠️ Vence em breve',
    border: 'border-amber-700/50',
  },
  EM_DIA: {
    badge: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    label: '⏳ A vencer',
    border: 'border-purple-900/40',
  },
  PAGO: {
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    label: '✓ Pago',
    border: 'border-emerald-800/40',
  },
}

const inputCls =
  'w-full bg-[#0a0a12] border border-purple-900/40 text-white rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-purple-500 transition-colors'

export default function Documentos() {
  const [data, setData] = useState<DocumentosResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [anoFiltro, setAnoFiltro] = useState<number>(new Date().getFullYear())
  const [catFiltro, setCatFiltro] = useState<string>('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const [categoria, setCategoria] = useState('IPVA')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState('')
  const [dataVencimento, setDataVencimento] = useState(todayLocalISO())
  const [totalParcelas, setTotalParcelas] = useState('1')
  const [valorEhTotal, setValorEhTotal] = useState(true)
  const [jaPago, setJaPago] = useState(false)
  const [incluirCustoKm, setIncluirCustoKm] = useState(true)
  const [observacoes, setObservacoes] = useState('')

  const carregar = (ano: number | null = anoFiltro) => {
    setLoading(true)
    api
      .getDocumentos(ano)
      .then((d) => setData(d as DocumentosResponse))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    carregar(anoFiltro)
  }, [anoFiltro])

  function resetForm() {
    setEditingId(null)
    setCategoria('IPVA')
    setDescricao('')
    setValor('')
    setDataVencimento(todayLocalISO())
    setTotalParcelas('1')
    setValorEhTotal(true)
    setJaPago(false)
    setIncluirCustoKm(true)
    setObservacoes('')
    setErro(null)
  }

  function startEdit(item: DocumentoFixo) {
    setEditingId(item.id)
    setCategoria(item.categoria)
    setDescricao(item.descricao)
    setValor(String(item.valor))
    setDataVencimento(item.dataVencimento)
    setTotalParcelas('1')
    setJaPago(item.status === 'PAGO')
    setIncluirCustoKm(item.incluirCustoKm)
    setObservacoes(item.observacoes || '')
    setErro(null)
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const numVal = Number(valor.replace(',', '.'))
    if (!Number.isFinite(numVal) || numVal <= 0) {
      setErro('Informe um valor válido maior que zero.')
      return
    }
    setSaving(true)
    setErro(null)
    try {
      if (editingId != null) {
        await api.updateDocumento(editingId, {
          categoria,
          descricao: descricao.trim() || `${categoria} ${dataVencimento.slice(0, 4)}`,
          anoReferencia: Number(dataVencimento.slice(0, 4)) || anoFiltro,
          valor: numVal,
          dataVencimento,
          status: jaPago ? 'PAGO' : 'PENDENTE',
          incluirCustoKm,
          observacoes: observacoes.trim() || null,
        })
      } else {
        await api.createDocumento({
          categoria,
          descricao: descricao.trim() || `${categoria} ${dataVencimento.slice(0, 4)}`,
          anoReferencia: Number(dataVencimento.slice(0, 4)) || anoFiltro,
          valor: numVal,
          valorEhTotal,
          dataVencimento,
          status: jaPago ? 'PAGO' : 'PENDENTE',
          totalParcelas: Number(totalParcelas) || 1,
          incluirCustoKm,
          observacoes: observacoes.trim() || null,
        })
      }
      setShowForm(false)
      resetForm()
      carregar(anoFiltro)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar documento/despesa.')
    } finally {
      setSaving(false)
    }
  }

  async function handleTogglePago(id: number) {
    await api.togglePagarDocumento(id)
    carregar(anoFiltro)
  }

  async function handleDelete(id: number) {
    if (!confirm('Excluir este registro de documento/custo fixo?')) return
    await api.deleteDocumento(id)
    if (editingId === id) {
      setShowForm(false)
      resetForm()
    }
    carregar(anoFiltro)
  }

  if (loading && !data) {
    return (
      <LoadingState
        message="Carregando Documentos & Custos Fixos..."
        subMessage="Verificando IPVA, Licenciamento, Seguro e vencimentos"
      />
    )
  }

  const itensFiltrados = (data?.itens || []).filter(
    (i) => !catFiltro || i.categoria === catFiltro
  )

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">
            Documentos &amp; Custos Fixos
          </h1>
          <p className="text-gray-400 text-sm mt-1">
            Controle de IPVA, Licenciamento, Seguro e taxas com alertas automáticos de vencimento.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={anoFiltro}
            onChange={(e) => setAnoFiltro(Number(e.target.value))}
            className="bg-[#16162a] border border-purple-900/40 text-white rounded-xl px-3 py-2 text-sm"
          >
            {(data?.anosDisponiveis || [new Date().getFullYear()]).map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              if (showForm) {
                setShowForm(false)
                resetForm()
              } else {
                resetForm()
                setShowForm(true)
              }
            }}
            className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold shadow-md shadow-purple-950/40 transition-colors"
          >
            {showForm ? 'Cancelar' : '+ Novo Documento'}
          </button>
        </div>
      </div>

      {/* Resumo Financeiro */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-[#16162a] border border-emerald-800/40 rounded-2xl p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wider">Pago em {anoFiltro}</p>
            <p className="text-xl sm:text-2xl font-bold text-emerald-300 mt-1">
              {formatBRL(data.resumo.totalPago)}
            </p>
          </div>
          <div className="bg-[#16162a] border border-amber-800/40 rounded-2xl p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wider">A Pagar</p>
            <p className="text-xl sm:text-2xl font-bold text-amber-300 mt-1">
              {formatBRL(data.resumo.totalPendente)}
            </p>
          </div>
          <div className="bg-[#16162a] border border-purple-800/40 rounded-2xl p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wider">Total do Ano</p>
            <p className="text-xl sm:text-2xl font-bold text-white mt-1">
              {formatBRL(data.resumo.totalGeral)}
            </p>
          </div>
          <div className="bg-[#16162a] border border-red-800/40 rounded-2xl p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wider">Atenção</p>
            <p className="text-sm font-semibold text-white mt-1.5">
              <span className="text-red-400">{data.resumo.qtdAtrasados} vencido(s)</span> ·{' '}
              <span className="text-amber-300">{data.resumo.qtdProximos} próx.</span>
            </p>
          </div>
        </div>
      )}

      {/* Formulário de Novo / Editar Documento */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#16162a] border border-purple-600/40 rounded-2xl p-5 space-y-4 animate-fadeIn"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">
              {editingId != null
                ? '✏️ Editar Documento / Despesa'
                : 'Cadastrar Despesa Anual / Parcelada'}
            </h2>
            {editingId != null && (
              <button
                type="button"
                onClick={() => {
                  setShowForm(false)
                  resetForm()
                }}
                className="text-xs text-gray-400 hover:text-white"
              >
                Cancelar edição
              </button>
            )}
          </div>

          {erro && (
            <div className="px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
              {erro}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Tipo *</label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className={inputCls}
              >
                {CATEGORIAS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.emoji} {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-gray-400 mb-1">Descrição</label>
              <input
                type="text"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder={`Ex: ${categoria} ${anoFiltro} / Porto Seguro`}
                className={inputCls}
              />
            </div>
          </div>

          <div
            className={`grid grid-cols-1 ${editingId == null ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-4`}
          >
            <div>
              <label className="block text-xs text-gray-400 mb-1">
                {editingId == null && Number(totalParcelas) > 1 && valorEhTotal
                  ? 'Valor Total (R$) *'
                  : 'Valor (R$) *'}
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                placeholder="Ex: 1200.00"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">
                {editingId == null ? '1º Vencimento *' : 'Vencimento *'}
              </label>
              <input
                type="date"
                required
                value={dataVencimento}
                onChange={(e) => setDataVencimento(e.target.value)}
                className={inputCls}
              />
            </div>
            {editingId == null && (
              <div>
                <label className="block text-xs text-gray-400 mb-1">Parcelas</label>
                <select
                  value={totalParcelas}
                  onChange={(e) => setTotalParcelas(e.target.value)}
                  className={inputCls}
                >
                  {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? 'Cota única (1x)' : `${n}x mensais`}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {editingId == null && Number(totalParcelas) > 1 && (
            <div className="flex flex-wrap gap-4 text-xs text-gray-300 bg-[#0d0d1a] p-3 rounded-xl border border-purple-900/30">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={valorEhTotal}
                  onChange={() => setValorEhTotal(true)}
                  className="accent-purple-500"
                />
                <span>Dividir o valor informado em {totalParcelas} parcelas iguais</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={!valorEhTotal}
                  onChange={() => setValorEhTotal(false)}
                  className="accent-purple-500"
                />
                <span>O valor informado já é o de cada parcela</span>
              </label>
            </div>
          )}

          <div>
            <label className="block text-xs text-gray-400 mb-1">Observações</label>
            <input
              type="text"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Apólice, RENAVAM, desconto cota única..."
              className={inputCls}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap gap-4 text-xs text-gray-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={jaPago}
                  onChange={(e) => setJaPago(e.target.checked)}
                  className="accent-emerald-500 rounded"
                />
                <span>
                  {editingId == null && Number(totalParcelas) > 1
                    ? 'Marcar 1ª parcela como paga'
                    : 'Marcado como pago'}
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={incluirCustoKm}
                  onChange={(e) => setIncluirCustoKm(e.target.checked)}
                  className="accent-purple-500 rounded"
                />
                <span>Incluir no Custo/KM do Dashboard</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {saving ? 'Salvando...' : editingId != null ? 'Salvar Alterações' : 'Salvar'}
            </button>
          </div>
        </form>
      )}

      {/* Filtros rápidos de categoria */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setCatFiltro('')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            catFiltro === ''
              ? 'bg-purple-600 text-white border-purple-500'
              : 'bg-[#16162a] text-gray-400 border-purple-900/30 hover:text-white'
          }`}
        >
          Todos
        </button>
        {CATEGORIAS.map((c) => (
          <button
            key={c.value}
            type="button"
            onClick={() => setCatFiltro(catFiltro === c.value ? '' : c.value)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              catFiltro === c.value
                ? 'bg-purple-600 text-white border-purple-500'
                : 'bg-[#16162a] text-gray-400 border-purple-900/30 hover:text-white'
            }`}
          >
            {c.emoji} {c.label}
          </button>
        ))}
      </div>

      {/* Lista de Documentos */}
      {itensFiltrados.length === 0 ? (
        <div className="bg-[#16162a] border border-purple-900/30 rounded-2xl p-10 text-center">
          <p className="text-3xl mb-2">📄</p>
          <p className="text-gray-300 font-medium text-sm">
            Nenhum documento ou custo fixo cadastrado em {anoFiltro}.
          </p>
          <p className="text-xs text-gray-500 mt-1">
            Cadastre IPVA, Licenciamento ou Seguro para acompanhar vencimentos e parcelas.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {itensFiltrados.map((item) => {
            const st = SITUACAO_STYLE[item.situacao] || SITUACAO_STYLE.EM_DIA
            const catInfo = CATEGORIAS.find((c) => c.value === item.categoria)
            return (
              <div
                key={item.id}
                className={`bg-[#16162a] border ${st.border} rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="text-2xl mt-0.5">{catInfo?.emoji || '📄'}</span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-white font-semibold text-sm truncate">
                        {item.descricao}
                      </h3>
                      {item.totalParcelas > 1 && (
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-purple-950/70 border border-purple-800/40 text-purple-300 font-medium">
                          Parcela {item.parcelaAtual}/{item.totalParcelas}
                        </span>
                      )}
                      <span className={`text-[11px] px-2 py-0.5 rounded-md border ${st.badge}`}>
                        {st.label}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 mt-1">
                      Vencimento:{' '}
                      <strong className="text-gray-200">
                        {formatDatePtBR(item.dataVencimento)}
                      </strong>
                      {item.status === 'PENDENTE' && (
                        <>
                          {' · '}
                          <span>
                            {item.diasParaVencimento < 0
                              ? `Atrasado há ${Math.abs(item.diasParaVencimento)} dia(s)`
                              : item.diasParaVencimento === 0
                                ? 'Vence hoje!'
                                : `Faltam ${item.diasParaVencimento} dia(s)`}
                          </span>
                        </>
                      )}
                      {item.status === 'PAGO' && item.dataPagamento && (
                        <> · Pago em {formatDatePtBR(item.dataPagamento)}</>
                      )}
                    </p>
                    {item.observacoes && (
                      <p className="text-xs text-gray-500 mt-0.5">{item.observacoes}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 border-t sm:border-t-0 border-purple-900/20 pt-2 sm:pt-0">
                  <span className="text-base font-bold text-white">{formatBRL(item.valor)}</span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleTogglePago(item.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                        item.status === 'PAGO'
                          ? 'bg-gray-800/60 border-gray-700 text-gray-300 hover:text-white'
                          : 'bg-emerald-600/25 border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/40'
                      }`}
                    >
                      {item.status === 'PAGO' ? '↩ Reabrir' : '✓ Marcar Pago'}
                    </button>

                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-purple-300 hover:bg-purple-900/20 transition-colors"
                      title="Editar documento"
                    >
                      ✏️
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="p-1.5 rounded-lg text-gray-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      title="Excluir"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
