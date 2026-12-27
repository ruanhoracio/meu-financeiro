-- Liga cada compra do cartao lida do banco ao lancamento que ela gerou.
-- A linha continua aqui mesmo que o lancamento seja apagado no app: e o
-- que impede uma compra removida de proposito de ser lancada de novo.
CREATE TABLE pluggy_lancados (
  transacao_id TEXT PRIMARY KEY,
  lancamento_id TEXT NOT NULL,
  dono TEXT NOT NULL,
  chave TEXT NOT NULL,   -- descricao|valor|dia: reconhece a compra se o banco trocar o id
  valor REAL NOT NULL,
  fatura TEXT NOT NULL
);
CREATE INDEX idx_pluggy_lancados_dono ON pluggy_lancados (dono);
