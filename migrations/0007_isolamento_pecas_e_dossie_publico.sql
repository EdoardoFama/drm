-- 0007_isolamento_pecas_e_dossie_publico.sql
-- 1. Isolamento de peças personalizadas por usuário (mantendo o catálogo padrão global com usuario_dono IS NULL)
-- 2. Links públicos somente-leitura para compartilhamento do Dossiê do Veículo (com opção de ocultar valores R$)

ALTER TABLE peca ADD COLUMN usuario_dono TEXT;

CREATE INDEX IF NOT EXISTS idx_peca_tipo_dono ON peca(tipo_veiculo, usuario_dono);

-- Vincula as peças personalizadas já existentes de CARRO ao respectivo dono das trocas
UPDATE peca
SET usuario_dono = (
  SELECT c.usuario
  FROM troca t
  JOIN carro c ON c.id = t.carro_id
  WHERE t.peca_id = peca.id
  LIMIT 1
)
WHERE id IN (91, 93, 95, 96, 97, 100)
  AND EXISTS (SELECT 1 FROM troca t WHERE t.peca_id = peca.id);

CREATE TABLE IF NOT EXISTS dossie_compartilhado (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  carro_id INTEGER NOT NULL REFERENCES carro(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  ocultar_valores INTEGER NOT NULL DEFAULT 0,
  ativo INTEGER NOT NULL DEFAULT 1,
  expira_em TEXT,
  acessos INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_dossie_compartilhado_carro ON dossie_compartilhado(carro_id);
CREATE INDEX IF NOT EXISTS idx_dossie_compartilhado_token ON dossie_compartilhado(token);
