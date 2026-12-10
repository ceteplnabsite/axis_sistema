-- Controle das dependências (DP) decididas no Conselho, com cópia dos dados de origem.
-- Aditivo: só cria uma tabela nova. Os dados entram pelo botão "Atualizar com o Conselho" da página.
CREATE TABLE IF NOT EXISTS "dependencias" (
  "id"                  TEXT PRIMARY KEY,
  "nota_final_id"       TEXT REFERENCES "notas_finais"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "matricula"           TEXT NOT NULL,
  "nome_estudante"      TEXT NOT NULL,
  "turma_origem_id"     TEXT,
  "turma_origem"        TEXT NOT NULL,
  "serie"               TEXT,
  "modalidade"          TEXT,
  "turno"               TEXT,
  "curso"               TEXT,
  "disciplina"          TEXT NOT NULL,
  "ano_origem"          INTEGER NOT NULL,
  "media"               DOUBLE PRECISION,
  "nota_recuperacao"    DOUBLE PRECISION,
  "categoria"           TEXT NOT NULL,
  "situacao"            TEXT NOT NULL DEFAULT 'PENDENTE',
  "professor"           TEXT,
  "nota_dependencia"    DOUBLE PRECISION,
  "observacao"          TEXT,
  "conselho_mudou"      BOOLEAN NOT NULL DEFAULT false,
  "criado_em"           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em"       TIMESTAMP(3) NOT NULL,
  "atualizado_por_nome" TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS "dependencias_nota_final_id_key" ON "dependencias"("nota_final_id");
CREATE INDEX IF NOT EXISTS "dependencias_ano_origem_idx" ON "dependencias"("ano_origem");
CREATE INDEX IF NOT EXISTS "dependencias_matricula_idx" ON "dependencias"("matricula");
