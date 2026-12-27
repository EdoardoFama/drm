import { useEffect, useState } from 'react'
import { api } from '../api/client'
import LoadingState from '../components/LoadingState'
import type { UserProfile } from '../types'

const inputCls =
  'w-full bg-[#0d0d1a] border border-purple-900/40 text-white rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-purple-500 transition-colors'

export default function Conta() {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)

  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [receberAlertas, setReceberAlertas] = useState(true)
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const [senhaAtual, setSenhaAtual] = useState('')
  const [novaSenha, setNovaSenha] = useState('')
  const [confirmarSenha, setConfirmarSenha] = useState('')
  const [savingPass, setSavingPass] = useState(false)
  const [passMsg, setPassMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const [testingEmail, setTestingEmail] = useState(false)
  const [testMsg, setTestMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    api
      .getMe()
      .then((d) => {
        const p = d as UserProfile
        setProfile(p)
        setNome(p.nome || p.username)
        setEmail(p.email?.endsWith('@perfil.drm.local') ? '' : p.email || '')
        setReceberAlertas(p.receberAlertasEmail !== false)
      })
      .finally(() => setLoading(false))
  }, [])

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault()
    setSavingProfile(true)
    setProfileMsg(null)
    try {
      const res = (await api.updateProfile({
        nome,
        email,
        receberAlertasEmail: receberAlertas,
      })) as { message?: string }
      setProfileMsg({ type: 'ok', text: res.message || 'Perfil salvo com sucesso!' })
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao atualizar perfil.',
      })
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault()
    setPassMsg(null)
    if (novaSenha !== confirmarSenha) {
      setPassMsg({ type: 'err', text: 'A confirmação da nova senha não confere.' })
      return
    }
    setSavingPass(true)
    try {
      const res = (await api.changePassword({ senhaAtual, novaSenha })) as { message?: string }
      setPassMsg({ type: 'ok', text: res.message || 'Senha alterada com sucesso!' })
      setSenhaAtual('')
      setNovaSenha('')
      setConfirmarSenha('')
    } catch (err) {
      setPassMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao alterar senha.',
      })
    } finally {
      setSavingPass(false)
    }
  }

  async function handleTestEmail() {
    setTestingEmail(true)
    setTestMsg(null)
    try {
      const res = (await api.testAlertEmail()) as { message?: string }
      setTestMsg({ type: 'ok', text: res.message || 'Verificação concluída!' })
    } catch (err) {
      setTestMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao testar envio de e-mail.',
      })
    } finally {
      setTestingEmail(false)
    }
  }

  if (loading) {
    return (
      <LoadingState
        message="Carregando Minha Conta..."
        subMessage="Buscando preferências de perfil, segurança e notificações"
      />
    )
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white">Minha Conta</h1>
        <p className="text-sm text-gray-400 mt-1">
          Gerencie seu e-mail, alertas automáticos de revisão e senha de acesso.
        </p>
      </div>

      {/* DADOS DO PERFIL & ALERTAS POR E-MAIL */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-[#16162a] border border-purple-900/30 rounded-2xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-purple-900/30 pb-4">
          <div>
            <h2 className="text-base font-bold text-white">Perfil &amp; Notificações</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Usuário de login: <strong className="text-purple-300">@{profile?.username}</strong>
            </p>
          </div>
          <span className="text-2xl">👤</span>
        </div>

        {profileMsg && (
          <div
            className={`px-4 py-3 rounded-xl text-xs border ${
              profileMsg.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border-red-500/30 text-red-300'
            }`}
          >
            {profileMsg.text}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1.5">Seu Nome</label>
            <input
              type="text"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Seu nome"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1.5">
              E-mail (para login e alertas)
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seuemail@gmail.com"
              className={inputCls}
            />
          </div>
        </div>

        <label className="flex items-start gap-3 p-4 rounded-xl bg-[#0d0d1a] border border-purple-900/30 cursor-pointer">
          <input
            type="checkbox"
            checked={receberAlertas}
            onChange={(e) => setReceberAlertas(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-purple-500 rounded"
          />
          <div className="text-xs">
            <p className="font-semibold text-white">
              Receber alertas automáticos de revisão e documentos por e-mail
            </p>
            <p className="text-gray-400 mt-0.5">
              O sistema verifica diariamente às 08h se alguma peça, garantia ou IPVA/Seguro entrou em prazo próximo ou vencido.
            </p>
          </div>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            disabled={testingEmail || !email.trim()}
            onClick={handleTestEmail}
            className="px-4 py-2 rounded-xl border border-purple-700/40 text-purple-300 hover:bg-purple-900/20 disabled:opacity-40 text-xs font-medium transition-colors"
          >
            {testingEmail ? '⏳ Verificando...' : '✉️ Enviar resumo de teste agora'}
          </button>

          <button
            type="submit"
            disabled={savingProfile}
            className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
          >
            {savingProfile ? 'Salvando...' : 'Salvar Perfil'}
          </button>
        </div>

        {testMsg && (
          <div
            className={`px-4 py-3 rounded-xl text-xs border ${
              testMsg.type === 'ok'
                ? 'bg-purple-500/10 border-purple-500/30 text-purple-200'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
          >
            {testMsg.text}
          </div>
        )}
      </form>

      {/* ALTERAR SENHA */}
      <form
        onSubmit={handleChangePassword}
        className="bg-[#16162a] border border-purple-900/30 rounded-2xl p-6 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-purple-900/30 pb-4">
          <div>
            <h2 className="text-base font-bold text-white">Alterar Senha</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Atualize sua senha mantendo sua sessão ativa por até 30 dias no celular.
            </p>
          </div>
          <span className="text-2xl">🔐</span>
        </div>

        {passMsg && (
          <div
            className={`px-4 py-3 rounded-xl text-xs border ${
              passMsg.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border-red-500/30 text-red-300'
            }`}
          >
            {passMsg.text}
          </div>
        )}

        <div>
          <label className="block text-xs text-gray-400 mb-1.5">Senha Atual</label>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={senhaAtual}
            onChange={(e) => setSenhaAtual(e.target.value)}
            placeholder="••••••••"
            className={inputCls}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1.5">Nova Senha</label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={novaSenha}
              onChange={(e) => setNovaSenha(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1.5">Confirmar Nova Senha</label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmarSenha}
              onChange={(e) => setConfirmarSenha(e.target.value)}
              placeholder="Repita a nova senha"
              className={inputCls}
            />
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={savingPass}
            className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
          >
            {savingPass ? 'Alterando...' : 'Atualizar Senha'}
          </button>
        </div>
      </form>
    </div>
  )
}
