import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'

export const runtime = 'nodejs'

/** Registra (no AuditLog) que a ata da turma foi impressa: quem e quando. */
export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ message: 'Não autorizado' }, { status: 401 })
  const { turmaId } = await request.json() as { turmaId?: string }
  if (!turmaId) return NextResponse.json({ message: 'Dados inválidos' }, { status: 400 })

  const turma = await prisma.turma.findUnique({ where: { id: turmaId }, select: { id: true } })
  if (!turma) return NextResponse.json({ message: 'Turma não encontrada' }, { status: 404 })

  if (!session.user.isSuperuser && !session.user.isDirecao) {
    const leciona = session.user.isPortalUser ? 0 : await prisma.disciplina.count({
      where: { turmaId, usuariosPermitidos: { some: { id: session.user.id } } }
    })
    if (!leciona) return NextResponse.json({ message: 'Sem permissão' }, { status: 403 })
  }

  await logAudit(session.user.id, 'CONSELHO', turmaId, 'UPDATE', { context: 'ATA_IMPRESSA' })
  return NextResponse.json({ ok: true })
}
