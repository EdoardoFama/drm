import type { Context } from 'hono'

export interface Env {
  DB: D1Database
  BUCKET?: R2Bucket
  ASSETS?: Fetcher

  JWT_SECRET?: string
  JWT_EXPIRATION_SECONDS?: string

  APP_ADMIN_USERNAME?: string
  APP_ADMIN_PASSWORD?: string
  APP_KAIO_USERNAME?: string
  APP_KAIO_PASSWORD?: string
  APP_TIGO_USERNAME?: string
  APP_TIGO_PASSWORD?: string
  APP_MONZA_USERNAME?: string
  APP_MONZA_PASSWORD?: string
  APP_LUISPAULO_USERNAME?: string
  APP_LUISPAULO_PASSWORD?: string

  MAIL_HOST?: string
  MAIL_PORT?: string
  MAIL_USERNAME?: string
  MAIL_PASSWORD?: string
  CORS_ALLOWED_ORIGINS?: string
}

export interface UsuarioRow {
  id: number
  username: string
  email: string
  nome: string
  password_hash: string
  email_verificado: number
  codigo_verificacao: string | null
  codigo_verificacao_expira_em: string | null
  codigo_enviado_em: string | null
  token_reset_senha: string | null
  token_reset_expira_em: string | null
  receber_alertas_email?: number
  criado_em: string
}

export interface Variables {
  username: string
}

export type AppEnv = {
  Bindings: Env
  Variables: Variables
}

export type AppContext = Context<AppEnv>

export interface CarroRow {
  id: number
  modelo: string
  ano: number
  motor: string | null
  versao: string | null
  placa: string | null
  km_atual: number
  cor: string | null
  foto_path: string | null
  observacoes: string | null
  usuario: string
  tipo_veiculo: string | null
}

export interface PecaJoinedRow {
  id: number
  nome: string
  categoria_id: number
  categoria_nome: string
  codigo_oem: string | null
  fabricante: string | null
  intervalo_km: number | null
  intervalo_meses: number | null
  observacoes: string | null
  tipo_veiculo: string | null
  usuario_dono?: string | null
}

export interface TrocaJoinedRow {
  id: number
  carro_id: number
  peca_id: number
  peca_nome: string
  categoria_nome: string
  tipo: string
  data_troca: string
  km: number | null
  valor: number
  mao_de_obra: number | null
  fornecedor: string | null
  garantia_meses: number | null
  observacoes: string | null
}

export interface AbastecimentoRow {
  id: number
  carro_id: number
  data: string
  km: number | null
  km_andados: number | null
  litros: number | null
  valor_litro: number | null
  valor_total: number
  tipo_combustivel: string | null
  posto: string | null
  tanque_cheio: number
  observacoes: string | null
  criado_em: string
}

export interface LeituraKmRow {
  id: number
  carro_id: number
  data: string
  km: number
  observacoes: string | null
}

export interface AnexoRow {
  id: number
  troca_id: number
  tipo: string
  nome_arquivo: string
  caminho: string
  descricao: string | null
  criado_em: string
}

export interface DespesaFixaRow {
  id: number
  carro_id: number
  categoria: string
  descricao: string
  ano_referencia: number
  valor: number
  data_vencimento: string
  data_pagamento: string | null
  status: string
  parcela_atual: number
  total_parcelas: number
  grupo_parcelamento: string | null
  incluir_custo_km: number
  observacoes: string | null
  criado_em: string
}

export interface DossieCompartilhadoRow {
  id: number
  carro_id: number
  token: string
  ocultar_valores: number
  ativo: number
  expira_em: string | null
  acessos: number
  criado_em: string
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

export function addMonthsISO(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const targetMonthIndex = (m - 1) + months
  const targetYear = y + Math.floor(targetMonthIndex / 12)
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12
  const maxDayInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  const clampedDay = Math.min(d, maxDayInTargetMonth)
  const dt = new Date(Date.UTC(targetYear, targetMonth, clampedDay))
  return dt.toISOString().slice(0, 10)
}

export function daysBetween(startISO: string, endISO: string): number {
  const [y1, m1, d1] = startISO.split('-').map(Number)
  const [y2, m2, d2] = endISO.split('-').map(Number)
  const t1 = Date.UTC(y1, m1 - 1, d1)
  const t2 = Date.UTC(y2, m2 - 1, d2)
  return Math.round((t2 - t1) / 86400000)
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function round3(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000
}
