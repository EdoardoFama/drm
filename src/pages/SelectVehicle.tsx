import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'

interface CarroDto {
  id: number
  modelo: string
  ano: number
  placa: string
  tipoVeiculo?: string
}

export default function SelectVehicle() {
  const [vehicles, setVehicles] = useState<CarroDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  
  const [creating, setCreating] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [newModel, setNewModel] = useState('')
  const [newYear, setNewYear] = useState('')
  const [newTipo, setNewTipo] = useState<'CARRO' | 'MOTO'>('CARRO')

  useEffect(() => {
    loadVehicles()
  }, [])

  const loadVehicles = async () => {
    try {
      const data = await api.listCarros()
      setVehicles(data as CarroDto[])
    } catch {
      setError('Erro ao carregar veículos.')
    } finally {
      setLoading(false)
    }
  }

  const handleSelect = (id: number) => {
    localStorage.setItem('vehicle_id', String(id))
    // reload to apply the new vehicle context to all requests
    window.location.href = '/'
  }

  const handleDelete = async (e: React.MouseEvent, v: CarroDto) => {
    e.stopPropagation()
    const ok = window.confirm(
      `Tem certeza que deseja excluir o veículo "${v.modelo} (${v.ano})"?\n\nTodos os abastecimentos, serviços, compras e documentos deste veículo serão apagados permanentemente.`
    )
    if (!ok) return

    setDeletingId(v.id)
    setError(null)
    try {
      await api.deleteCarro(v.id)
      if (localStorage.getItem('vehicle_id') === String(v.id)) {
        localStorage.removeItem('vehicle_id')
        localStorage.removeItem('cached_carro')
      }
      setVehicles((prev) => prev.filter((item) => item.id !== v.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir veículo.')
    } finally {
      setDeletingId(null)
    }
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreating(true)
    try {
      const created = await api.createCarro({
        modelo: newModel,
        ano: parseInt(newYear) || 2024,
        kmAtual: 0,
        tipoVeiculo: newTipo
      }) as CarroDto
      handleSelect(created.id)
    } catch {
      setError('Erro ao criar veículo.')
      setCreating(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0a0a12] flex items-center justify-center px-4">
      {/* Glow de fundo */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-purple-700/10 rounded-full blur-3xl" />
      </div>

      <div className="relative w-full max-w-md">
        <div className="text-center mb-8">
          <img
            src="/icons/icon-192.png?v=3"
            alt="Capi Garage"
            className="w-20 h-20 rounded-2xl border border-purple-500/40 mx-auto mb-4 shadow-lg shadow-purple-950/50 object-cover"
          />
          <p className="text-xs font-extrabold tracking-widest uppercase text-purple-300/80 mb-1">
            Capi Garage
          </p>
          <h1 className="text-2xl font-bold text-white">Selecione seu Veículo</h1>
          <p className="text-gray-500 text-sm mt-1">Escolha qual veículo deseja gerenciar</p>
        </div>

        <div className="bg-[#13131f] border border-purple-900/40 rounded-2xl p-6 md:p-8 shadow-xl shadow-purple-950/30">
          {error && (
            <div className="mb-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
              {error}
            </div>
          )}

          {loading ? (
            <div className="text-center text-gray-400 py-4">Carregando veículos...</div>
          ) : (
            <div className="space-y-3">
              {vehicles.length === 0 && (
                <p className="text-center text-sm text-gray-500 py-3">
                  Nenhum veículo cadastrado ainda. Adicione o primeiro abaixo!
                </p>
              )}
              {vehicles.map(v => {
                const isMoto = v.tipoVeiculo === 'MOTO' || v.modelo?.toLowerCase().includes('moto') || v.modelo?.toLowerCase().includes('suzuki')
                return (
                  <div
                    key={v.id}
                    className="w-full bg-[#0d0d1a] border border-purple-900/40 rounded-xl p-3.5 hover:border-purple-500 hover:bg-purple-900/10 transition-all flex justify-between items-center gap-2 group"
                  >
                    <button
                      type="button"
                      onClick={() => handleSelect(v.id)}
                      className="flex-1 text-left flex items-center gap-3 min-w-0"
                    >
                      <span className="text-2xl shrink-0">{isMoto ? '🏍️' : '🚗'}</span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-white font-medium group-hover:text-purple-400 transition-colors truncate">
                            {v.modelo}
                          </h3>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase shrink-0 ${isMoto ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'}`}>
                            {isMoto ? 'Moto' : 'Carro'}
                          </span>
                        </div>
                        <p className="text-sm text-gray-500 truncate">Ano: {v.ano} {v.placa ? `· Placa: ${v.placa}` : ''}</p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={deletingId === v.id}
                        onClick={(e) => handleDelete(e, v)}
                        title="Excluir veículo"
                        className="p-2 rounded-lg text-gray-500 hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-40"
                      >
                        {deletingId === v.id ? '⏳' : '🗑️'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelect(v.id)}
                        aria-label={`Abrir ${v.modelo}`}
                        className="p-1.5 text-purple-500 opacity-70 group-hover:opacity-100 transition-opacity"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                        </svg>
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <div className="mt-8 pt-8 border-t border-purple-900/30">
            <h3 className="text-sm font-semibold text-gray-400 mb-4 uppercase tracking-wider">Adicionar Novo Veículo</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setNewTipo('CARRO')}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-all flex items-center justify-center gap-2 ${
                    newTipo === 'CARRO'
                      ? 'bg-purple-600/30 border-purple-500 text-white'
                      : 'bg-[#0d0d1a] border-purple-900/40 text-gray-400 hover:text-white'
                  }`}
                >
                  <span>🚗</span> Carro
                </button>
                <button
                  type="button"
                  onClick={() => setNewTipo('MOTO')}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-all flex items-center justify-center gap-2 ${
                    newTipo === 'MOTO'
                      ? 'bg-amber-600/30 border-amber-500 text-amber-200'
                      : 'bg-[#0d0d1a] border-purple-900/40 text-gray-400 hover:text-white'
                  }`}
                >
                  <span>🏍️</span> Moto
                </button>
              </div>
              <div>
                <input
                  type="text"
                  required
                  value={newModel}
                  onChange={e => setNewModel(e.target.value)}
                  placeholder={newTipo === 'MOTO' ? 'Modelo da Moto (ex: Suzuki V-Strom 650 XT)' : 'Modelo (ex: Honda Civic)'}
                  className="w-full bg-[#0d0d1a] border border-purple-900/40 text-white rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-purple-500 transition-colors placeholder-gray-700"
                />
              </div>
              <div>
                <input
                  type="number"
                  required
                  value={newYear}
                  onChange={e => setNewYear(e.target.value)}
                  placeholder="Ano (ex: 2024)"
                  className="w-full bg-[#0d0d1a] border border-purple-900/40 text-white rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:border-purple-500 transition-colors placeholder-gray-700"
                />
              </div>
              <button
                type="submit"
                disabled={creating}
                className="w-full bg-purple-600/20 text-purple-400 border border-purple-500/30 hover:bg-purple-600/30 hover:text-purple-300 disabled:opacity-50 py-2.5 rounded-lg font-semibold text-sm transition-all"
              >
                {creating ? 'Criando...' : '+ Cadastrar Veículo'}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-purple-900/20 flex items-center justify-between text-xs text-gray-400">
              <Link to="/conta" className="hover:text-purple-300 transition-colors">
                👤 Minha Conta
              </Link>
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('jwt_token')
                  localStorage.removeItem('vehicle_id')
                  localStorage.removeItem('cached_carro')
                  window.location.href = '/login?logout'
                }}
                className="hover:text-red-400 transition-colors"
              >
                🚪 Sair da conta
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
