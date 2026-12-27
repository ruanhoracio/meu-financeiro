-- Hoje, Tarefas, Agenda e Notas, vindas do meu-assessor.
-- Sao so do Ruan: a API recusa estas tabelas para o outro perfil
-- (`so: 'eu'` em worker/esquema.ts).
--
-- Prazo e horario ficam no relogio de Brasilia, sem fuso:
--   'YYYY-MM-DD' (o dia todo) ou 'YYYY-MM-DDTHH:MM'.
-- Os campos *_em sao instantes em UTC, como no resto do banco.

CREATE TABLE projetos (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'cliente' CHECK (tipo IN ('cliente', 'interno', 'pessoal')),
  cor TEXT NOT NULL DEFAULT '#7E9CC4',
  ativo INTEGER NOT NULL DEFAULT 1,
  meta_videos_mensal INTEGER NOT NULL DEFAULT 10
);

CREATE TABLE tarefas (
  id TEXT PRIMARY KEY,
  titulo TEXT NOT NULL,
  descricao TEXT,
  projeto_id TEXT REFERENCES projetos(id) ON DELETE SET NULL,
  prazo TEXT,                      -- NULL = para hoje
  prioridade TEXT NOT NULL DEFAULT 'media' CHECK (prioridade IN ('baixa', 'media', 'alta', 'urgente')),
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'fazendo', 'concluida', 'cancelada')),
  recorrencia TEXT,                -- diaria | semanal | mensal | 'seg,qua,sex'
  parent_id TEXT REFERENCES tarefas(id) ON DELETE CASCADE,
  etiquetas TEXT NOT NULL DEFAULT '[]',
  ordem INTEGER NOT NULL DEFAULT 0,
  concluida_em TEXT,
  criado_em TEXT NOT NULL
);
CREATE INDEX idx_tarefas_parent ON tarefas(parent_id);

CREATE TABLE eventos (
  id TEXT PRIMARY KEY,
  titulo TEXT NOT NULL,
  inicio TEXT NOT NULL,
  fim TEXT,
  local TEXT,
  recorrencia TEXT NOT NULL DEFAULT 'unico' CHECK (recorrencia IN ('unico', 'semanal', 'mensal')),
  projeto_id TEXT REFERENCES projetos(id) ON DELETE SET NULL,
  origem TEXT,
  criado_em TEXT NOT NULL
);

CREATE TABLE notas (
  id TEXT PRIMARY KEY,
  titulo TEXT,
  conteudo TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  projeto_id TEXT REFERENCES projetos(id) ON DELETE SET NULL,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
