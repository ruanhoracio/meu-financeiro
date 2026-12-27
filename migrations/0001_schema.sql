-- Schema do meu financeiro no D1 (SQLite), equivalente ao do Supabase
-- (supabase-schema.sql). Diferencas de representacao, todas tratadas
-- pela API em worker/:
--   UUID        -> TEXT (gerado pelo Worker)
--   DECIMAL     -> REAL, arredondado a 2 casas na escrita
--   BOOLEAN     -> INTEGER 0/1
--   TEXT[]      -> TEXT com JSON
--   TIMESTAMPTZ -> TEXT ISO 8601 em UTC
--   DATE        -> TEXT 'YYYY-MM-DD'

CREATE TABLE perfis (
  id TEXT PRIMARY KEY,
  dono TEXT NOT NULL UNIQUE CHECK (dono IN ('eu', 'esposa')),
  nome TEXT NOT NULL,
  avatar_url TEXT,
  updated_at TEXT
);

CREATE TABLE categorias (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  icone TEXT DEFAULT '📦',
  cor TEXT DEFAULT '#820AD1',
  keywords TEXT DEFAULT '[]',
  created_by TEXT,
  created_at TEXT
);

CREATE TABLE lancamentos (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  dono TEXT NOT NULL CHECK (dono IN ('eu', 'esposa', 'conjunto')),
  mes INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  ano INTEGER NOT NULL,
  categoria_id TEXT REFERENCES categorias(id) ON DELETE SET NULL,
  descricao TEXT,
  valor REAL NOT NULL DEFAULT 0,
  tipo TEXT NOT NULL DEFAULT 'parcela_unica' CHECK (tipo IN ('fixa', 'parcela_unica', 'parcelado')),
  status TEXT NOT NULL DEFAULT 'aguardando' CHECK (status IN ('pago', 'aguardando', 'proximo_mes')),
  data_vencimento TEXT,
  created_at TEXT,
  parcela_atual INTEGER DEFAULT NULL,
  parcelas_total INTEGER DEFAULT NULL,
  origem TEXT NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual', 'cartao'))
);
CREATE INDEX idx_lancamentos_mes ON lancamentos (ano, mes);

CREATE TABLE rendas (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  dono TEXT NOT NULL CHECK (dono IN ('eu', 'esposa')),
  mes INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  ano INTEGER NOT NULL,
  valor REAL NOT NULL DEFAULT 0,
  UNIQUE (dono, mes, ano)
);

CREATE TABLE cofrinhos (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  icone TEXT DEFAULT '🏆',
  cor TEXT DEFAULT '#820AD1',
  valor_alvo REAL NOT NULL DEFAULT 0,
  valor_atual REAL NOT NULL DEFAULT 0,
  descricao TEXT,
  concluido INTEGER DEFAULT 0,
  created_at TEXT,
  data_fim TEXT DEFAULT NULL
);

CREATE TABLE aportes_cofrinhos (
  id TEXT PRIMARY KEY,
  cofrinho_id TEXT NOT NULL REFERENCES cofrinhos(id) ON DELETE CASCADE,
  user_id TEXT,
  dono TEXT NOT NULL CHECK (dono IN ('eu', 'esposa')),
  valor REAL NOT NULL DEFAULT 0,
  data TEXT DEFAULT (date('now')),
  observacao TEXT,
  created_at TEXT
);
CREATE INDEX idx_aportes_cofrinho ON aportes_cofrinhos (cofrinho_id);

CREATE TABLE freelas (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  dono TEXT NOT NULL CHECK (dono IN ('eu', 'esposa')),
  mes INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  ano INTEGER NOT NULL,
  nome_servico TEXT NOT NULL,
  valor REAL NOT NULL DEFAULT 0,
  recebido INTEGER NOT NULL DEFAULT 0,
  created_at TEXT,
  data_pagamento TEXT DEFAULT NULL
);
CREATE INDEX idx_freelas_mes ON freelas (ano, mes);

-- Mesmo gatilho do Supabase (update_cofrinho_valor): o saldo do cofrinho
-- acompanha os aportes. ROUND mantem as 2 casas do DECIMAL original.
CREATE TRIGGER trg_aporte_inserido AFTER INSERT ON aportes_cofrinhos
BEGIN
  UPDATE cofrinhos SET valor_atual = ROUND(valor_atual + NEW.valor, 2) WHERE id = NEW.cofrinho_id;
END;

CREATE TRIGGER trg_aporte_removido AFTER DELETE ON aportes_cofrinhos
BEGIN
  UPDATE cofrinhos SET valor_atual = ROUND(valor_atual - OLD.valor, 2) WHERE id = OLD.cofrinho_id;
END;

-- ---- Novas, sem equivalente no Supabase ----

-- Senha de cada perfil, conferida no servidor. No Supabase a senha ficava
-- so no localStorage de cada aparelho. Fica fora de `perfis` para nunca
-- sair numa consulta do app.
CREATE TABLE credenciais (
  dono TEXT PRIMARY KEY CHECK (dono IN ('eu', 'esposa')),
  sal TEXT NOT NULL,
  hash TEXT NOT NULL,
  falhas INTEGER NOT NULL DEFAULT 0,
  bloqueado_ate TEXT,
  atualizado_em TEXT NOT NULL
);

-- Foto de perfil (256x256), que ficava no Storage do Supabase.
CREATE TABLE avatares (
  dono TEXT PRIMARY KEY CHECK (dono IN ('eu', 'esposa')),
  tipo TEXT NOT NULL,
  dados BLOB NOT NULL,
  atualizado_em TEXT NOT NULL
);
