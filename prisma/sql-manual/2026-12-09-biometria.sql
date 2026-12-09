-- Biometria: leitores (ESP32), digitais cadastradas (template criptografado) e fila de comandos do leitor.
-- Aditivo: só cria tabelas novas. Seguro rodar mais de uma vez.
CREATE TABLE IF NOT EXISTS "leitores_biometricos" (
  "id"             TEXT PRIMARY KEY,
  "nome"           TEXT NOT NULL,
  "token_hash"     TEXT NOT NULL UNIQUE,
  "ativo"          BOOLEAN NOT NULL DEFAULT true,
  "ultimo_contato" TIMESTAMP(3),
  "criado_em"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "criado_por_id"  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS "digitais_biometricas" (
  "id"                TEXT PRIMARY KEY,
  "estudante_id"      TEXT REFERENCES "estudantes"("matricula") ON DELETE CASCADE ON UPDATE CASCADE,
  "user_id"           TEXT REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "dedo"              TEXT NOT NULL,
  "template"          TEXT NOT NULL,
  "tamanho"           INTEGER NOT NULL,
  "autorizacao"       TEXT NOT NULL,
  "cadastrado_em"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cadastrado_por_id" TEXT NOT NULL,
  "leitor_id"         TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS "digitais_biometricas_estudante_id_dedo_key" ON "digitais_biometricas"("estudante_id","dedo");
CREATE UNIQUE INDEX IF NOT EXISTS "digitais_biometricas_user_id_dedo_key" ON "digitais_biometricas"("user_id","dedo");
CREATE TABLE IF NOT EXISTS "comandos_leitor" (
  "id"            TEXT PRIMARY KEY,
  "leitor_id"     TEXT NOT NULL REFERENCES "leitores_biometricos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "tipo"          TEXT NOT NULL,
  "estudante_id"  TEXT,
  "user_id"       TEXT,
  "nome_pessoa"   TEXT NOT NULL,
  "dedo"          TEXT NOT NULL,
  "autorizacao"   TEXT NOT NULL,
  "status"        TEXT NOT NULL DEFAULT 'PENDENTE',
  "mensagem"      TEXT,
  "criado_em"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL,
  "criado_por_id" TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "comandos_leitor_leitor_id_status_idx" ON "comandos_leitor"("leitor_id","status");

-- Conferência de digital repetida: o leitor compara a digital nova com todas as cadastradas antes de salvar.
ALTER TABLE "comandos_leitor" ADD COLUMN IF NOT EXISTS "conferido_em" TIMESTAMP(3);
