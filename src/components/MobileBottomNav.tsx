import { useEffect, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import SuggestionInput from './SuggestionInput'
import { todayLocalISO } from '../utils/iosHelpers'

interface QuickFuelMemory {
  litros: string[]
  valorTotal: string[]
  postos: string[]
  observacoes: string[]
}

function loadFuelMemory(): QuickFuelMemory {
  try {
    const vid = localStorage.getItem('vehicle_id') || 'default'
    const raw = localStorage.getItem(`combustivel_memoria_${vid}`)
    if (!raw) return { litros: [], valorTotal: [], postos: [], observacoes: [] }
    const parsed = JSON.parse(raw)
    return {
      litros: Array.isArray(parsed.litros) ? parsed.litros : [],
      valorTotal: Array.isArray(parsed.valorTotal) ? parsed.valorTotal : [],
      postos: Array.isArray(parsed.postos) ? parsed.postos : [],
      observacoes: Array.isArray(parsed.observacoes) ? parsed.observacoes : [],
    }
  } catch {
    return { litros: [], valorTotal: [], postos: [], observacoes: [] }
  }
}

function pushUnique(list: string[], val: string): string[] {
  const clean = val.trim()
  if (!clean) return list
  return [clean, ...list.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 20)
}

interface MobileBottomNavProps {
  onVehicleUpdated?: () => void
}

export default function MobileBottomNav({ onVehicleUpdated }: MobileBottomNavProps) {
  const navigate = useNavigate()
  const [quickOpen, setQuickOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState(false)

  const [valorTotal, setValorTotal] = useState('')
  const [litros, setLitros] = useState('')
  const [km, setKm] = useState('')
  const [posto, setPosto] = useState('')
  const [tipoCombustivel, setTipoCombustivel] = useState('Gasolina')
  const [memoria, setMemoria] = useState<QuickFuelMemory>(() => loadFuelMemory())

  useEffect(() => {
    if (quickOpen) {
      setMemoria(loadFuelMemory())
      setErro(null)
      setSucesso(false)
    }
  }, [quickOpen])

  async function handleQuickFuelSubmit(e: React.FormEvent) {
    e.preventDefault()
    const vTotal = Number(valorTotal.replace(',', '.'))
    if (!Number.isFinite(vTotal) || vTotal <= 0) {
      setErro('Informe o valor total abastecido.')
      return
    }
    const vLitros = litros.trim() ? Number(litros.replace(',', '.')) : null
    const vKm = km.trim() ? Number(km.replace(/\D/g, '')) : null

    setSaving(true)
    setErro(null)
    try {
      await api.createAbastecimento({
        data: todayLocalISO(),
        valorTotal: vTotal,
        litros: vLitros && Number.isFinite(vLitros) ? vLitros : null,
        km: vKm && Number.isFinite(vKm) ? vKm : null,
        posto: posto.trim() || null,
        tipoCombustivel,
        tanqueCheio: true,
      })

      const vid = localStorage.getItem('vehicle_id') || 'default'
      const nextMem: QuickFuelMemory = {
        ...memoria,
        valorTotal: pushUnique(memoria.valorTotal, String(vTotal)),
        litros: vLitros ? pushUnique(memoria.litros, String(vLitros)) : memoria.litros,
        postos: posto.trim() ? pushUnique(memoria.postos, posto.trim()) : memoria.postos,
      }
      localStorage.setItem(`combustivel_memoria_${vid}`, JSON.stringify(nextMem))

      setSucesso(true)
      setValorTotal('')
      setLitros('')
      setKm('')
      onVehicleUpdated?.()

      setTimeout(() => {
        setQuickOpen(false)
        setSucesso(false)
        if (window.location.pathname === '/combustivel' || window.location.pathname === '/') {
          window.location.reload()
        }
      }, 700)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao registrar abastecimento.')
    } finally {
      setSaving(false)
    }
  }

  function jumpTo(path: string) {
    setQuickOpen(false)
    navigate(path)
  }

  const tabCls = ({ isActive }: { isActive: boolean }) =>
    `flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 text-[10px] font-medium transition-colors ${
      isActive ? 'text-purple-300 font-semibold' : 'text-gray-400 hover:text-gray-200'
    }`

  const inputCls =
    'w-full bg-[#0a0a12] border border-purple-900/40 text-white rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-purple-500 transition-colors'

  return (
    <>
      {/* BARRA INFERIOR FIXA (SOMENTE MOBILE) */}
      <nav
        aria-label="Navegação rápida"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#0c0c17]/95 backdrop-blur-md border-t border-purple-900/40 pb-safe select-none"
      >
        <div className="grid grid-cols-5 items-center h-16 px-1 max-w-md mx-auto">
          <NavLink to="/" end className={tabCls}>
            <span className="text-lg leading-none">📊</span>
            <span>Início</span>
          </NavLink>

          <NavLink to="/combustivel" className={tabCls}>
            <span className="text-lg leading-none">⛽</span>
            <span>Combustível</span>
          </NavLink>

          {/* BOTÃO CENTRAL + RÁPIDO */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              aria-label="Lançamento rápido"
              className="-mt-5 w-13 h-13 w-[52px] h-[52px] rounded-2xl bg-gradient-to-br from-purple-500 to-indigo-600 text-white text-2xl font-bold shadow-lg shadow-purple-900/60 border border-purple-300/30 flex items-center justify-center active:scale-95 transition-transform"
            >
              +
            </button>
          </div>

          <NavLink to="/servicos" className={tabCls}>
            <span className="text-lg leading-none">🔧</span>
            <span>Serviços</span>
          </NavLink>

          <NavLink to="/alertas" className={tabCls}>
            <span className="text-lg leading-none">🔔</span>
            <span>Alertas</span>
          </NavLink>
        </div>
      </nav>

      {/* SHEET / MODAL DE LANÇAMENTO RÁPIDO NA BOMBA DO POSTO */}
      {quickOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
          onClick={() => setQuickOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#131322] border-t sm:border border-purple-800/50 rounded-t-3xl sm:rounded-2xl p-5 pb-safe-4 shadow-2xl shadow-black"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-purple-600/25 border border-purple-500/30 flex items-center justify-center text-lg">
                  ⛽
                </span>
                <div>
                  <h2 className="text-base font-bold text-white leading-tight">
                    Abastecimento Rápido
                  </h2>
                  <p className="text-[11px] text-gray-400">
                    Lance direto na bomba em segundos
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/5 text-gray-400 hover:text-white flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            {erro && (
              <div className="mb-3 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
                {erro}
              </div>
            )}

            {sucesso ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-3xl">✅</p>
                <p className="text-emerald-300 font-semibold text-sm">
                  Abastecimento registrado com sucesso!
                </p>
              </div>
            ) : (
              <form onSubmit={handleQuickFuelSubmit} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-gray-400 mb-1">
                      Valor Total (R$) *
                    </label>
                    <SuggestionInput
                      type="number"
                      step="0.01"
                      required
                      value={valorTotal}
                      onChange={setValorTotal}
                      suggestions={memoria.valorTotal}
                      placeholder="Ex: 150.00"
                      suffix="R$"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-gray-400 mb-1">Litros</label>
                    <SuggestionInput
                      type="number"
                      step="0.01"
                      value={litros}
                      onChange={setLitros}
                      suggestions={memoria.litros}
                      placeholder="Ex: 25.4"
                      suffix="L"
                      className={inputCls}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-gray-400 mb-1">
                      Hodômetro (KM)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={km}
                      onChange={(e) => setKm(e.target.value)}
                      placeholder="Atualiza o painel"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-gray-400 mb-1">Combustível</label>
                    <select
                      value={tipoCombustivel}
                      onChange={(e) => setTipoCombustivel(e.target.value)}
                      className={inputCls}
                    >
                      <option value="Gasolina">Gasolina</option>
                      <option value="Gasolina Aditivada">Aditivada</option>
                      <option value="Etanol">Etanol</option>
                      <option value="Diesel">Diesel</option>
                      <option value="GNV">GNV</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Posto</label>
                  <SuggestionInput
                    value={posto}
                    onChange={setPosto}
                    suggestions={memoria.postos}
                    placeholder="Ex: Shell, Petrobras, Ipiranga..."
                    className={inputCls}
                  />
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 text-white font-semibold text-sm shadow-lg shadow-purple-950/50 transition-all"
                >
                  {saving ? 'Salvando...' : '⛽ Salvar Abastecimento'}
                </button>
              </form>
            )}

            {/* Outros atalhos rápidos */}
            <div className="mt-4 pt-3 border-t border-purple-900/30">
              <p className="text-[10px] uppercase tracking-wider text-gray-500 font-semibold mb-2">
                Outros lançamentos rápidos
              </p>
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => jumpTo('/servicos')}
                  className="flex flex-col items-center gap-1 p-2 rounded-xl bg-[#0c0c17] border border-purple-900/30 hover:border-purple-500/50 text-[11px] text-gray-300"
                >
                  <span className="text-base">🔧</span>
                  <span>Serviço</span>
                </button>
                <button
                  type="button"
                  onClick={() => jumpTo('/compras')}
                  className="flex flex-col items-center gap-1 p-2 rounded-xl bg-[#0c0c17] border border-purple-900/30 hover:border-purple-500/50 text-[11px] text-gray-300"
                >
                  <span className="text-base">🛒</span>
                  <span>Compra</span>
                </button>
                <button
                  type="button"
                  onClick={() => jumpTo('/documentos')}
                  className="flex flex-col items-center gap-1 p-2 rounded-xl bg-[#0c0c17] border border-purple-900/30 hover:border-purple-500/50 text-[11px] text-gray-300"
                >
                  <span className="text-base">📄</span>
                  <span>IPVA/Doc</span>
                </button>
                <button
                  type="button"
                  onClick={() => jumpTo('/hodometro')}
                  className="flex flex-col items-center gap-1 p-2 rounded-xl bg-[#0c0c17] border border-purple-900/30 hover:border-purple-500/50 text-[11px] text-gray-300"
                >
                  <span className="text-base">📏</span>
                  <span>KM</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
