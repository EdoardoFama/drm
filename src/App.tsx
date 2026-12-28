import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Sidebar from './components/Sidebar'
import TopHeader from './components/TopHeader'
import MobileBottomNav from './components/MobileBottomNav'
import LoadingState from './components/LoadingState'
import { api } from './api/client'

// Code-splitting por rota (React.lazy) para abertura rápida no 4G / PWA
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Compras = lazy(() => import('./pages/Compras'))
const Servicos = lazy(() => import('./pages/Servicos'))
const Pecas = lazy(() => import('./pages/Pecas'))
const PecaDetalhe = lazy(() => import('./pages/PecaDetalhe'))
const Login = lazy(() => import('./pages/Login'))
const Cadastro = lazy(() => import('./pages/Cadastro'))
const RecuperarSenha = lazy(() => import('./pages/RecuperarSenha'))
const Carro = lazy(() => import('./pages/Carro'))
const Alertas = lazy(() => import('./pages/Alertas'))
const Garantia = lazy(() => import('./pages/Garantia'))
const Timeline = lazy(() => import('./pages/Timeline'))
const Hodometro = lazy(() => import('./pages/Hodometro'))
const Combustivel = lazy(() => import('./pages/Combustivel'))
const Projecao = lazy(() => import('./pages/Projecao'))
const Problemas = lazy(() => import('./pages/Problemas'))
const Documentos = lazy(() => import('./pages/Documentos'))
const Conta = lazy(() => import('./pages/Conta'))
const Relatorio = lazy(() => import('./pages/Relatorio'))
const DossiePublico = lazy(() => import('./pages/DossiePublico'))
const Glossario = lazy(() => import('./pages/Glossario'))
const SelectVehicle = lazy(() => import('./pages/SelectVehicle'))

interface CarroInfo {
  modelo?: string
  ano?: number
  placa?: string
  kmAtual?: number
  tipoVeiculo?: string
}

function PageFallback() {
  return <LoadingState message="Carregando..." subMessage="Preparando tela" />
}

function Layout() {
  const { pathname } = useLocation()
  const token = localStorage.getItem('jwt_token')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [carro, setCarro] = useState<CarroInfo | null>(() => {
    try {
      const cached = localStorage.getItem('cached_carro')
      return cached ? JSON.parse(cached) : null
    } catch {
      return null
    }
  })

  const refreshCarro = useCallback(() => {
    const vehicleId = localStorage.getItem('vehicle_id')
    if (token && vehicleId) {
      api
        .getCarro()
        .then((data: unknown) => {
          const c = data as CarroInfo
          if (c && c.modelo) {
            setCarro(c)
            localStorage.setItem('cached_carro', JSON.stringify(c))
          }
        })
        .catch(() => {})
    }
  }, [token])

  useEffect(() => {
    refreshCarro()
  }, [refreshCarro, pathname])

  if (pathname.startsWith('/dossie/')) {
    return (
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/dossie/:token" element={<DossiePublico />} />
        </Routes>
      </Suspense>
    )
  }

  if (pathname === '/login') {
    if (token) return <Navigate to="/" replace />
    return (
      <Suspense fallback={<PageFallback />}>
        <Login />
      </Suspense>
    )
  }

  if (pathname === '/cadastro') {
    if (token) return <Navigate to="/" replace />
    return (
      <Suspense fallback={<PageFallback />}>
        <Cadastro />
      </Suspense>
    )
  }

  if (pathname === '/recuperar-senha') {
    if (token) return <Navigate to="/" replace />
    return (
      <Suspense fallback={<PageFallback />}>
        <RecuperarSenha />
      </Suspense>
    )
  }

  if (!token) {
    return <Navigate to="/login" replace />
  }

  const vehicleId = localStorage.getItem('vehicle_id')
  if (!vehicleId && pathname !== '/select-vehicle' && pathname !== '/conta') {
    return <Navigate to="/select-vehicle" replace />
  }

  if (pathname === '/select-vehicle') {
    return (
      <Suspense fallback={<PageFallback />}>
        <SelectVehicle />
      </Suspense>
    )
  }

  return (
    <div className="min-h-dvh-safe bg-[#0a0a12] text-gray-100 flex flex-col md:flex-row">
      {/* Sidebar Desktop e Drawer Mobile */}
      <Sidebar
        carro={carro}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      {/* Área Principal de Conteúdo */}
      <div className="flex-1 min-w-0 md:pl-64 xl:pl-72 flex flex-col min-h-dvh-safe">
        <TopHeader
          carro={carro}
          onOpenMobile={() => setMobileOpen(true)}
        />
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:py-8 animate-fadeIn">
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/compras" element={<Compras />} />
              <Route path="/servicos" element={<Servicos />} />
              <Route path="/pecas" element={<Pecas />} />
              <Route path="/pecas/:id" element={<PecaDetalhe />} />
              <Route path="/carro" element={<Carro />} />
              <Route path="/alertas" element={<Alertas />} />
              <Route path="/garantia" element={<Garantia />} />
              <Route path="/timeline" element={<Timeline />} />
              <Route path="/hodometro" element={<Hodometro />} />
              <Route path="/combustivel" element={<Combustivel />} />
              <Route path="/projecao" element={<Projecao />} />
              <Route path="/problemas" element={<Problemas />} />
              <Route path="/documentos" element={<Documentos />} />
              <Route path="/conta" element={<Conta />} />
              <Route path="/relatorio" element={<Relatorio />} />
              <Route path="/glossario" element={<Glossario />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>

      {/* Barra inferior rápida no celular + Botão central + */}
      {vehicleId && <MobileBottomNav onVehicleUpdated={refreshCarro} />}
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/*" element={<Layout />} />
      </Routes>
    </BrowserRouter>
  )
}
