import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import type { Categoria, Peca } from '../types'
import LoadingState from '../components/LoadingState'

const inputCls =
  'w-full bg-[#0a0a12] border border-purple-900/40 text-white rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-purple-500 transition-colors'

export default function Pecas() {
  const [pecas, setPecas] = useState<Peca[]>([])
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [carroNome, setCarroNome] = useState<string>('Catálogo de Peças')

  const [showCreate, setShowCreate] = useState(false)
  const [nome, setNome] = useState('')
  const [categoriaId, setCategoriaId] = useState('')
  const [fabricante, setFabricante] = useState('')
  const [codigoOem, setCodigoOem] = useState('')
  const [intervaloKm, setIntervaloKm] = useState('')
  const [intervaloMeses, setIntervaloMeses] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    try {
      const cached = localStorage.getItem('cached_carro')
      if (cached) {
        const c = JSON.parse(cached)
        if (c?.modelo) setCarroNome(`Catálogo de Peças · ${c.modelo}`)
      }
    } catch {}
    api
      .getCarro()
      .then((c: unknown) => {
        const info = c as { modelo?: string }
        if (info?.modelo) setCarroNome(`Catálogo de Peças · ${info.modelo}`)
      })
      .catch(() => {})
    api
      .getCategorias()
      .then((cats) => setCategorias(cats as Categoria[]))
      .catch(() => {})
  }, [])

  const carregarPecas = (q?: string) => {
    api.getPecas(q || undefined).then((d) => {
      setPecas(d as Peca[])
      setLoading(false)
    })
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      carregarPecas(query)
    }, 250)
    return () => clearTimeout(timer)
  }, [query])

  async function handleCreatePeca(e: React.FormEvent) {
    e.preventDefault()
    if (!nome.trim() || !categoriaId) {
      setErro('Informe o nome e a categoria da peça.')
      return
    }
    setSaving(true)
    setErro(null)
    try {
      await api.createPeca({
        nome: nome.trim(),
        categoriaId: Number(categoriaId),
        fabricante: fabricante.trim() || null,
        codigoOem: codigoOem.trim() || null,
        intervaloKm: intervaloKm.trim() ? Number(intervaloKm) : null,
        intervaloMeses: intervaloMeses.trim() ? Number(intervaloMeses) : null,
        observacoes: observacoes.trim() || null,
      })
      setNome('')
      setCategoriaId('')
      setFabricante('')
      setCodigoOem('')
      setIntervaloKm('')
      setIntervaloMeses('')
      setObservacoes('')
      setShowCreate(false)
      carregarPecas(query)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao criar peça.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteCustom(e: React.MouseEvent, p: Peca) {
    e.preventDefault()
    e.stopPropagation()
    if (!confirm(`Excluir a peça personalizada "${p.nome}"?`)) return
    try {
      await api.deletePeca(p.id)
      setPecas((prev) => prev.filter((item) => item.id !== p.id))
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Não foi possível excluir a peça.')
    }
  }

  const grouped = pecas.reduce<Record<string, Peca[]>>((acc, p) => {
    const cat = p.categoria.nome
    if (!acc[cat]) acc[cat] = []
    acc[cat].push(p)
    return acc
  }, {})

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Peças &amp; Catálogo</h1>
          <p className="text-gray-400 text-sm mt-1">{carroNome}</p>
        </div>

        <button
          type="button"
          onClick={() => {
            setErro(null)
            setShowCreate((s) => !s)
          }}
          className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold shadow-md shadow-purple-950/40 transition-colors"
        >
          {showCreate ? 'Cancelar' : '+ Nova Peça'}
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreatePeca}
          className="bg-[#16162a] border border-purple-500/40 rounded-2xl p-5 space-y-4 animate-fadeIn"
        >
          <div>
            <h2 className="text-base font-bold text-white">Adicionar Peça Personalizada</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Fica visível apenas na sua conta (não altera o catálogo dos outros usuários).
            </p>
          </div>

          {erro && (
            <div className="px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
              {erro}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Nome da Peça / Serviço *</label>
              <input
                type="text"
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Bieleta dianteira / Limpeza de bicos"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">Categoria *</label>
              <select
                required
                value={categoriaId}
                onChange={(e) => setCategoriaId(e.target.value)}
                className={inputCls}
              >
                <option value="">Selecione...</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Fabricante</label>
              <input
                type="text"
                value={fabricante}
                onChange={(e) => setFabricante(e.target.value)}
                placeholder="Ex: Bosch, Cofap..."
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">Código OEM / Ref.</label>
              <input
                type="text"
                value={codigoOem}
                onChange={(e) => setCodigoOem(e.target.value)}
                placeholder="Ex: 26300-02503"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">
                Intervalo Revisão (KM)
              </label>
              <input
                type="number"
                min={0}
                value={intervaloKm}
                onChange={(e) => setIntervaloKm(e.target.value)}
                placeholder="Ex: 10000"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">
                Intervalo (Meses)
              </label>
              <input
                type="number"
                min={0}
                value={intervaloMeses}
                onChange={(e) => setIntervaloMeses(e.target.value)}
                placeholder="Ex: 12"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-400 mb-1">Observações</label>
            <input
              type="text"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Especificação, torque, equivalentes..."
              className={inputCls}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {saving ? 'Criando...' : 'Criar Peça'}
            </button>
          </div>
        </form>
      )}

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar peça ou categoria..."
        className="w-full bg-[#16162a] border border-purple-900/40 text-white rounded-xl px-5 py-3 text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/50 placeholder-gray-600 transition-colors"
      />

      {loading ? (
        <LoadingState
          message="Carregando catálogo de peças..."
          subMessage="Buscando lista de peças cadastradas e categorias"
        />
      ) : pecas.length === 0 ? (
        <div className="text-center py-12 text-gray-500">Nenhuma peça encontrada.</div>
      ) : (
        <div className="space-y-6">
          {Object.entries(grouped)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([cat, items]) => (
              <div key={cat}>
                <h2 className="text-xs font-semibold text-purple-400 uppercase tracking-widest mb-3 px-1">
                  {cat}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {items.map((p) => (
                    <Link
                      key={p.id}
                      to={`/pecas/${p.id}`}
                      className="bg-[#16162a] border border-purple-900/30 hover:border-purple-600/60 rounded-xl p-4 transition-all hover:bg-[#1c1c35] group flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-white font-medium group-hover:text-purple-300 transition-colors">
                            {p.nome}
                          </p>
                          {p.personalizada && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-300 font-medium">
                              Minha peça
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-3 mt-2 text-xs text-gray-500">
                          {p.intervaloKm && (
                            <span>⟳ {p.intervaloKm.toLocaleString('pt-BR')} km</span>
                          )}
                          {p.intervaloMeses && <span>📅 {p.intervaloMeses} meses</span>}
                          {p.fabricante && <span>🏭 {p.fabricante}</span>}
                        </div>
                      </div>

                      {p.personalizada && (
                        <button
                          type="button"
                          onClick={(e) => handleDeleteCustom(e, p)}
                          title="Excluir peça personalizada (se sem registros)"
                          className="p-1 rounded-lg text-gray-500 hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                        >
                          🗑️
                        </button>
                      )}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  )
}
