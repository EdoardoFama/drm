-- 0003: Tabela de usuários com suporte a cadastro, verificação via e-mail (Gmail SMTP) e recuperação de senha
CREATE TABLE IF NOT EXISTS usuario (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nome TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  email_verificado INTEGER NOT NULL DEFAULT 0,
  codigo_verificacao TEXT,
  codigo_verificacao_expira_em TEXT,
  codigo_enviado_em TEXT,
  token_reset_senha TEXT,
  token_reset_expira_em TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_usuario_username ON usuario(username);
CREATE INDEX IF NOT EXISTS idx_usuario_email ON usuario(email);
