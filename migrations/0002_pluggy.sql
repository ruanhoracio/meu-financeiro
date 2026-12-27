-- Copia local dos dados bancarios lidos pela Pluggy (Open Finance), so
-- para exibicao no painel "Meu Nubank" de cada perfil. O Worker mantem
-- estas tabelas em dia (worker/pluggy.ts); o app nunca fala com a Pluggy.
--
-- Nao guarda CPF, numero completo de conta nem documento de terceiros.

CREATE TABLE pluggy_contas (
  id TEXT PRIMARY KEY,
  dono TEXT NOT NULL CHECK (dono IN ('eu', 'esposa')),  -- perfil do app
  tipo TEXT NOT NULL,              -- BANK | CREDIT
  nome TEXT,
  final TEXT,                      -- ultimos 4 digitos
  saldo REAL NOT NULL DEFAULT 0,   -- conta: saldo; cartao: fatura atual
  limite REAL,
  disponivel REAL,
  minimo REAL,
  fechamento TEXT,
  vencimento TEXT,
  bandeira TEXT,
  nivel TEXT,
  atualizado_em TEXT
);

CREATE TABLE pluggy_transacoes (
  id TEXT PRIMARY KEY,
  conta_id TEXT NOT NULL,
  data TEXT NOT NULL,              -- ISO em UTC
  descricao TEXT,
  valor REAL NOT NULL,             -- conta: negativo = saida; cartao: positivo = compra
  tipo TEXT,                       -- DEBIT | CREDIT
  status TEXT,                     -- POSTED | PENDING
  categoria TEXT,
  operacao TEXT,                   -- PIX, CARTAO, BOLETO, RESGATE_APLIC_FINANCEIRA...
  contraparte TEXT,                -- nome de quem enviou/recebeu (Pix)
  cartao_final TEXT,
  parcela INTEGER,
  parcelas INTEGER,
  data_compra TEXT,
  fatura TEXT,                     -- 'YYYY-MM' da fatura em que a compra cai
  alterado_em TEXT                 -- updatedAt da Pluggy: detecta mudanca
);
CREATE INDEX idx_pluggy_tx_conta_data ON pluggy_transacoes (conta_id, data);
CREATE INDEX idx_pluggy_tx_fatura ON pluggy_transacoes (conta_id, fatura);

CREATE TABLE pluggy_faturas (
  id TEXT PRIMARY KEY,
  conta_id TEXT NOT NULL,
  vencimento TEXT NOT NULL,
  fechamento TEXT,
  total REAL NOT NULL DEFAULT 0,
  minimo REAL
);

-- Estado da sincronizacao, em pares chave/valor. As chaves de cada perfil
-- levam o prefixo "<dono>:".
CREATE TABLE pluggy_estado (
  chave TEXT PRIMARY KEY,
  valor TEXT
);
