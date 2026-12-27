-- Pipeline, Entregas, Conteudos e Links, vindos do meu-assessor.
-- So do Ruan, como as da 0005 (`so: 'eu'` em worker/esquema.ts).
--
-- `prazo` e `data` ficam no relogio de Brasilia, sem fuso:
--   'YYYY-MM-DD' ou 'YYYY-MM-DDTHH:MM'. Os campos *_em sao UTC.

CREATE TABLE videos (
  id TEXT PRIMARY KEY,
  titulo TEXT NOT NULL,
  projeto_id TEXT REFERENCES projetos(id) ON DELETE SET NULL,
  formato TEXT NOT NULL DEFAULT 'outro' CHECK (formato IN ('reels', 'vsl', 'criativo', 'aula', 'institucional', 'outro')),
  estagio TEXT NOT NULL DEFAULT 'briefing' CHECK (estagio IN ('briefing', 'cortando', 'revisao', 'entregue')),
  prazo TEXT,
  estimativa_horas REAL,
  horas_reais REAL,
  aguardando TEXT NOT NULL DEFAULT 'eu' CHECK (aguardando IN ('eu', 'cliente', 'gravacao', 'aprovacao')),
  link_bruto TEXT,
  link_entrega TEXT,
  instrucoes TEXT,
  rodadas_alteracao INTEGER NOT NULL DEFAULT 0,
  movido_em TEXT NOT NULL,         -- ultima troca de etapa
  entregue_em TEXT,
  criado_em TEXT NOT NULL
);

-- O que foi entregue em cada mes. As que nascem do Pipeline tem video_id e
-- acompanham o video (worker/trabalho.ts); as outras sao escritas a mao.
CREATE TABLE entregas_mensais (
  id TEXT PRIMARY KEY,
  titulo TEXT NOT NULL,
  formato TEXT NOT NULL DEFAULT 'outro' CHECK (formato IN ('reels', 'vsl', 'criativo', 'aula', 'institucional', 'outro')),
  concluido INTEGER NOT NULL DEFAULT 0,
  mes INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  ano INTEGER NOT NULL,
  projeto_id TEXT REFERENCES projetos(id) ON DELETE SET NULL,
  video_id TEXT UNIQUE REFERENCES videos(id) ON DELETE SET NULL,
  criado_em TEXT NOT NULL
);

CREATE TABLE conteudos (
  id TEXT PRIMARY KEY,
  titulo TEXT NOT NULL,
  roteiro TEXT,
  status TEXT NOT NULL DEFAULT 'ideia' CHECK (status IN ('ideia', 'roteiro', 'gravado', 'editado', 'agendado', 'postado')),
  canais TEXT NOT NULL DEFAULT '[]',
  data TEXT,
  link TEXT,
  ordem INTEGER NOT NULL DEFAULT 0,
  zernio_post_id TEXT UNIQUE,      -- preenchido quando veio do Zernio
  zernio_status TEXT,
  sincronizado_em TEXT,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

CREATE TABLE links (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  titulo TEXT,
  descricao TEXT,
  colecao TEXT NOT NULL DEFAULT 'Geral',
  favorito INTEGER NOT NULL DEFAULT 0,
  ordem INTEGER NOT NULL DEFAULT 0,
  tags TEXT NOT NULL DEFAULT '[]',
  criado_em TEXT NOT NULL
);
