-- 0004_documentos_perfil_e_notificacoes.sql
-- Preferência de alertas por e-mail no perfil, módulo de Documentos/Custos Fixos (IPVA, Licenciamento, Seguro) e controle de envio do Cron diário.

ALTER TABLE usuario ADD COLUMN receber_alertas_email INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS despesa_fixa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  carro_id INTEGER NOT NULL REFERENCES carro(id) ON DELETE CASCADE,
  categoria TEXT NOT NULL DEFAULT 'IPVA', -- IPVA, LICENCIAMENTO, SEGURO, VISTORIA, MULTA, OUTROS
  descricao TEXT NOT NULL,
  ano_referencia INTEGER NOT NULL,
  valor REAL NOT NULL DEFAULT 0,
  data_vencimento TEXT NOT NULL, -- YYYY-MM-DD
  data_pagamento TEXT,           -- YYYY-MM-DD quando pago
  status TEXT NOT NULL DEFAULT 'PENDENTE', -- PENDENTE, PAGO
  parcela_atual INTEGER NOT NULL DEFAULT 1,
  total_parcelas INTEGER NOT NULL DEFAULT 1,
  grupo_parcelamento TEXT,
  incluir_custo_km INTEGER NOT NULL DEFAULT 1,
  observacoes TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_despesa_fixa_carro_venc ON despesa_fixa(carro_id, data_vencimento);
CREATE INDEX IF NOT EXISTS idx_despesa_fixa_carro_ano ON despesa_fixa(carro_id, ano_referencia);

CREATE TABLE IF NOT EXISTS notificacao_alerta_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  carro_id INTEGER NOT NULL REFERENCES carro(id) ON DELETE CASCADE,
  chave_alerta TEXT NOT NULL,
  enviado_em TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(carro_id, chave_alerta)
);

CREATE INDEX IF NOT EXISTS idx_notif_alerta_carro ON notificacao_alerta_log(carro_id);
