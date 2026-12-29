-- Dinheiro guardado nas caixinhas do Nubank (cada aplicacao e um CDB/RDB na
-- Pluggy). Copia so para exibir em "Meu Nubank": guarda apenas as ativas e e
-- refeita a cada leitura do banco. A Pluggy nao informa o nome da caixinha.
CREATE TABLE pluggy_investimentos (
  id TEXT PRIMARY KEY,
  dono TEXT NOT NULL CHECK (dono IN ('eu', 'esposa')),
  tipo TEXT,                       -- CDB, LCI, ...
  saldo REAL NOT NULL DEFAULT 0,   -- ja sem imposto
  bruto REAL,
  aplicado REAL,
  resgatavel REAL,                 -- quanto o banco deixa tirar agora
  taxa REAL,                       -- 120 = 120% do indexador
  indexador TEXT,                  -- CDI, ...
  data TEXT,                       -- dia da aplicacao
  vencimento TEXT
);
CREATE INDEX idx_pluggy_inv_dono ON pluggy_investimentos (dono);
