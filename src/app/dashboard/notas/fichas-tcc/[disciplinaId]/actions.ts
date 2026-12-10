"use server"
// Salva o que o professor digita nas Fichas de Avaliação do TCC (título padrão, data, título/orientador de cada aluno).
// Só quem pode lançar notas na disciplina (professor vinculado, Direção, admin) e só no TCC do 3º ano e dos 4º e 5º módulos.
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { canGradeDisciplina } from "@/lib/permissions"
import { temFichaTcc } from "@/lib/ficha-tcc"

async function podeEditar(disciplinaId: string) {
  const session = await auth()
  if (!session?.user) throw new Error('Sessão expirada. Entre de novo.')
  const d = await prisma.disciplina.findUnique({ where: { id: disciplinaId }, select: { nome: true, turmaId: true, turma: { select: { serie: true } } } })
  if (!d || !temFichaTcc(d.nome, d.turma.serie)) throw new Error('Disciplina não encontrada')
  if (!(await canGradeDisciplina(session.user, disciplinaId))) throw new Error('Sem permissão nesta disciplina')
  return { userId: session.user.id, turmaId: d.turmaId }
}

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined)

export async function salvarFichaTurma(disciplinaId: string, dados: { tituloPadrao?: string | null; dataApresentacao?: string | null }) {
  const { userId } = await podeEditar(disciplinaId)
  const data: { tituloPadrao?: string | null; dataApresentacao?: string | null } = {}
  if ('tituloPadrao' in dados) data.tituloPadrao = dados.tituloPadrao === null ? null : texto(dados.tituloPadrao, 200) ?? null
  if ('dataApresentacao' in dados) {
    const d = dados.dataApresentacao ?? ''
    data.dataApresentacao = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null
  }
  await prisma.fichaTccTurma.upsert({
    where: { disciplinaId },
    create: { disciplinaId, ...data, atualizadoPorId: userId },
    update: { ...data, atualizadoPorId: userId },
  })
  return { ok: true }
}

export async function salvarFichaAluno(disciplinaId: string, estudanteId: string, dados: { titulo?: string | null; orientador?: string | null; excluido?: boolean }) {
  const { userId, turmaId } = await podeEditar(disciplinaId)
  const est = await prisma.estudante.findUnique({ where: { matricula: estudanteId }, select: { turmaId: true } })
  if (!est || est.turmaId !== turmaId) throw new Error('Aluno não é desta turma')
  const data: { titulo?: string | null; orientador?: string | null; excluido?: boolean } = {}
  if ('titulo' in dados) data.titulo = texto(dados.titulo, 200) || null            // vazio = usa o título padrão
  if ('orientador' in dados) data.orientador = texto(dados.orientador, 120) || null // vazio = professor da disciplina
  if (typeof dados.excluido === 'boolean') data.excluido = dados.excluido
  await prisma.fichaTccAluno.upsert({
    where: { disciplinaId_estudanteId: { disciplinaId, estudanteId } },
    create: { disciplinaId, estudanteId, ...data, atualizadoPorId: userId },
    update: { ...data, atualizadoPorId: userId },
  })
  return { ok: true }
}
