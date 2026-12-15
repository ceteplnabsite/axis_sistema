import { prisma } from "./prisma"

interface GradingUser {
  id: string
  isSuperuser?: boolean | null
  isDirecao?: boolean | null
  isPortalUser?: boolean | null
}

// Define quem pode lançar/alterar notas, recuperação e decisões de conselho de uma disciplina:
// superusuários e direção podem tudo; contas do portal (pais/alunos) nunca podem;
// professores só podem na(s) disciplina(s) em que estão explicitamente vinculados.
export async function canGradeDisciplina(user: GradingUser, disciplinaId: string): Promise<boolean> {
  if (!user || user.isPortalUser) return false
  if (user.isSuperuser || user.isDirecao) return true

  const disciplina = await prisma.disciplina.findUnique({
    where: { id: disciplinaId },
    select: {
      usuariosPermitidos: {
        where: { id: user.id },
        select: { id: true }
      }
    }
  })

  return !!disciplina && disciplina.usuariosPermitidos.length > 0
}

export const MSG_ATA_IMPRESSA = 'A ata do Conselho desta turma já foi impressa: as notas e decisões ficam travadas para professores. Procure a Direção se precisar corrigir algo.'

/**
 * Trava depois do Conselho: com a ata da turma impressa (registro ATA_IMPRESSA no AuditLog), só Direção e
 * superusuário alteram notas, recuperação ou decisões — para o professor não mudar o que o Conselho já decidiu.
 * Devolve a mensagem de bloqueio, ou null se pode seguir.
 */
export async function bloqueioPorAta(user: GradingUser, disciplinaId: string): Promise<string | null> {
  if (!user || user.isSuperuser || user.isDirecao) return null
  const d = await prisma.disciplina.findUnique({ where: { id: disciplinaId }, select: { turmaId: true } })
  if (!d) return null
  const n = await prisma.auditLog.count({
    where: { entityType: 'CONSELHO', entityId: d.turmaId, details: { contains: 'ATA_IMPRESSA' } }
  })
  return n > 0 ? MSG_ATA_IMPRESSA : null
}
