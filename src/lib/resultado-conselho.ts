// Resultado do Conselho no /resultados: a partir de uma data (Configurações) o aluno vê a nota da
// recuperação e a decisão do Conselho em cada disciplina. Antes disso, só a Direção vê, em prévia.
import { auth } from '@/lib/auth'
import { dataValida, hojeNaBahia } from '@/config/lembrete-notas'

/** Data padrão em que o resultado do Conselho aparece para os alunos (se a configuração não existir) */
export const CONSELHO_INICIO_PADRAO = '2026-12-21'

export const inicioDoConselho = (inicio: string | null | undefined) => dataValida(inicio) ? inicio : CONSELHO_INICIO_PADRAO

/** O resultado do Conselho já está liberado para os alunos? (AAAA-MM-DD no horário da Bahia) */
export const conselhoLiberado = (inicio: string | null | undefined) => hojeNaBahia() >= inicioDoConselho(inicio)

/** Prévia: só Direção e admin veem o resultado do Conselho antes da data */
export async function podeVerPrevia() {
  const s = await auth()
  return !!s?.user && !s.user.isPortalUser && !!(s.user.isSuperuser || s.user.isDirecao)
}
