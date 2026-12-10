-- Resultado do Conselho no /resultados: data a partir da qual o aluno vê a nota da recuperação e a decisão do Conselho
ALTER TABLE configs ADD COLUMN IF NOT EXISTS resultado_conselho_inicio TEXT NOT NULL DEFAULT '2026-12-21';
