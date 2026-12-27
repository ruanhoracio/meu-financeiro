-- Quantas vezes seguidas o perfil ja foi bloqueado por senha errada.
-- Cada bloqueio dura mais que o anterior (5, 15, 60 min); zera ao acertar.
ALTER TABLE credenciais ADD COLUMN bloqueios INTEGER NOT NULL DEFAULT 0;
