-- 0001_schema.sql: Schema completo do DRM para Cloudflare D1 (SQLite)
-- Consolida as migrations V1, V3, V4, V6, V7, V9, V11 e V14

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS carro (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    modelo TEXT NOT NULL,
    ano INTEGER NOT NULL,
    motor TEXT,
    versao TEXT,
    placa TEXT,
    km_atual INTEGER NOT NULL DEFAULT 0,
    cor TEXT,
    foto_path TEXT,
    observacoes TEXT,
    usuario TEXT NOT NULL DEFAULT 'delrey',
    tipo_veiculo TEXT NOT NULL DEFAULT 'CARRO'
);

CREATE INDEX IF NOT EXISTS idx_carro_usuario ON carro(usuario);

CREATE TABLE IF NOT EXISTS categoria_peca (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS peca (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    categoria_id INTEGER NOT NULL,
    codigo_oem TEXT,
    fabricante TEXT,
    intervalo_km INTEGER,
    intervalo_meses INTEGER,
    observacoes TEXT,
    tipo_veiculo TEXT NOT NULL DEFAULT 'CARRO',
    FOREIGN KEY (categoria_id) REFERENCES categoria_peca(id)
);

CREATE INDEX IF NOT EXISTS idx_peca_nome ON peca(nome);
CREATE INDEX IF NOT EXISTS idx_peca_categoria ON peca(categoria_id);
CREATE INDEX IF NOT EXISTS idx_peca_tipo_veiculo ON peca(tipo_veiculo);

CREATE TABLE IF NOT EXISTS troca (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    carro_id INTEGER NOT NULL,
    peca_id INTEGER NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'SERVICO',
    data_troca TEXT NOT NULL,
    km INTEGER,
    valor REAL NOT NULL DEFAULT 0,
    fornecedor TEXT,
    garantia_meses INTEGER,
    mao_de_obra REAL DEFAULT 0,
    observacoes TEXT,
    FOREIGN KEY (carro_id) REFERENCES carro(id),
    FOREIGN KEY (peca_id) REFERENCES peca(id)
);

CREATE INDEX IF NOT EXISTS idx_troca_carro ON troca(carro_id);
CREATE INDEX IF NOT EXISTS idx_troca_data ON troca(data_troca);
CREATE INDEX IF NOT EXISTS idx_troca_peca ON troca(peca_id);

CREATE TABLE IF NOT EXISTS anexo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    troca_id INTEGER NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'NOTA',
    nome_arquivo TEXT NOT NULL,
    caminho TEXT NOT NULL,
    descricao TEXT,
    criado_em TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (troca_id) REFERENCES troca(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_anexo_troca ON anexo(troca_id);

CREATE TABLE IF NOT EXISTS problema (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    carro_id INTEGER NOT NULL,
    titulo TEXT NOT NULL,
    sintoma TEXT NOT NULL,
    data_inicio TEXT NOT NULL,
    data_resolucao TEXT,
    troca_id_resolveu INTEGER,
    observacoes TEXT,
    FOREIGN KEY (carro_id) REFERENCES carro(id),
    FOREIGN KEY (troca_id_resolveu) REFERENCES troca(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_problema_carro ON problema(carro_id);

CREATE TABLE IF NOT EXISTS problema_peca_suspeita (
    problema_id INTEGER NOT NULL,
    peca_id INTEGER NOT NULL,
    PRIMARY KEY (problema_id, peca_id),
    FOREIGN KEY (problema_id) REFERENCES problema(id) ON DELETE CASCADE,
    FOREIGN KEY (peca_id) REFERENCES peca(id)
);

CREATE TABLE IF NOT EXISTS leitura_km (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    carro_id INTEGER NOT NULL,
    data TEXT NOT NULL,
    km INTEGER NOT NULL,
    observacoes TEXT,
    criado_em TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (carro_id) REFERENCES carro(id)
);

CREATE INDEX IF NOT EXISTS idx_leitura_carro_data ON leitura_km(carro_id, data);

CREATE TABLE IF NOT EXISTS abastecimento (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    carro_id INTEGER NOT NULL,
    data TEXT NOT NULL,
    km INTEGER,
    km_andados INTEGER,
    litros REAL,
    valor_litro REAL,
    valor_total REAL NOT NULL,
    tipo_combustivel TEXT,
    posto TEXT,
    tanque_cheio INTEGER NOT NULL DEFAULT 1,
    observacoes TEXT,
    criado_em TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (carro_id) REFERENCES carro(id)
);

CREATE INDEX IF NOT EXISTS idx_abast_carro_data ON abastecimento(carro_id, data);

-- Fallback automático de armazenamento binário em D1 caso o bucket R2 ainda não esteja ativado
CREATE TABLE IF NOT EXISTS file_storage (
    key TEXT PRIMARY KEY,
    content_type TEXT NOT NULL,
    data BLOB NOT NULL,
    criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
