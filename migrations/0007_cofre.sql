-- Cofre de logins do Ruan. `cifra` e `verificador` saem prontos do navegador
-- (AES-256-GCM com chave tirada da senha do cofre): aqui ninguem consegue ler.
-- As duas tabelas ficam fora de worker/esquema.ts; so worker/cofre.ts mexe nelas.
CREATE TABLE cofre_chave (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  salt TEXT NOT NULL,
  verificador TEXT NOT NULL
);

CREATE TABLE cofre_itens (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  categoria TEXT,
  favorito INTEGER NOT NULL DEFAULT 0 CHECK (favorito IN (0, 1)),
  cifra TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
