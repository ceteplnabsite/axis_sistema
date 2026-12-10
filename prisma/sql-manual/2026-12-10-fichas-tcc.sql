-- Fichas de Avaliação do TCC: o que o professor digita (título padrão, data, título/orientador de cada aluno).
-- Aditivo: só cria tabelas novas.
CREATE TABLE IF NOT EXISTS "fichas_tcc_turma" (
  "disciplina_id"     TEXT PRIMARY KEY REFERENCES "disciplinas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "titulo_padrao"     TEXT,
  "data_apresentacao" TEXT,
  "atualizado_em"     TIMESTAMP(3) NOT NULL,
  "atualizado_por_id" TEXT
);

CREATE TABLE IF NOT EXISTS "fichas_tcc_aluno" (
  "id"                TEXT PRIMARY KEY,
  "disciplina_id"     TEXT NOT NULL REFERENCES "disciplinas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "estudante_id"      TEXT NOT NULL REFERENCES "estudantes"("matricula") ON DELETE CASCADE ON UPDATE CASCADE,
  "titulo"            TEXT,
  "orientador"        TEXT,
  "excluido"          BOOLEAN NOT NULL DEFAULT false,
  "atualizado_em"     TIMESTAMP(3) NOT NULL,
  "atualizado_por_id" TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS "fichas_tcc_aluno_disciplina_id_estudante_id_key" ON "fichas_tcc_aluno"("disciplina_id","estudante_id");
