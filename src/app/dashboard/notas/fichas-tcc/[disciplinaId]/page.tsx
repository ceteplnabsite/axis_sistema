// Fichas de Avaliação do TCC (3º ano, 4º e 5º módulos): uma ficha por aluno aprovado, com a média distribuída nos critérios.
// Regra da escola: TCC NÃO tem recuperação. Aprovado = média das unidades ≥ 5; abaixo disso o aluno vai ao
// Conselho já em Dependência no TCC (não sai ficha).
// Acesso: professor vinculado à disciplina, Direção e admin.
import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { canGradeDisciplina } from "@/lib/permissions"
import { ESTUDANTE_ATIVO } from "@/lib/notas-pendentes"
import { isTurmaSemestral, mediaDasUnidades, NOTA_MINIMA } from "@/lib/conselho"
import { distribuirMedia, temFichaTcc, TITULO_GENERICO_TCC } from "@/lib/ficha-tcc"
import FichasTccClient, { type AlunoFicha, type AlunoFora } from "./FichasTccClient"

export const metadata = { title: 'Áxis - Fichas do TCC' }
export const runtime = 'nodejs'

export default async function FichasTccPage({ params }: { params: Promise<{ disciplinaId: string }> }) {
  const session = await auth()
  if (!session) redirect("/login")
  const { disciplinaId } = await params

  const disciplina = await prisma.disciplina.findUnique({
    where: { id: disciplinaId },
    select: {
      id: true, nome: true,
      turma: { select: { id: true, nome: true, serie: true, curso: true, modalidade: true } },
      usuariosPermitidos: { select: { name: true, username: true }, orderBy: { name: 'asc' } },
    },
  })
  if (!disciplina || !temFichaTcc(disciplina.nome, disciplina.turma.serie)) redirect("/dashboard/notas")
  if (!(await canGradeDisciplina(session.user, disciplinaId))) redirect("/dashboard/notas")

  const semestral = isTurmaSemestral(disciplina.turma.modalidade)
  const estudantes = await prisma.estudante.findMany({
    where: { turmaId: disciplina.turma.id, ...ESTUDANTE_ATIVO },
    select: {
      matricula: true, nome: true,
      notas: {
        where: { disciplinaId },
        select: { nota1: true, nota2: true, nota3: true, status: true, isDesistenteUnid1: true, isDesistenteUnid2: true, isDesistenteUnid3: true },
      },
    },
    orderBy: { nome: 'asc' },
  })

  const aprovados: AlunoFicha[] = []
  const fora: AlunoFora[] = []
  for (const e of estudantes) {
    const n = e.notas[0]
    if (!n) { fora.push({ nome: e.nome, motivo: 'sem notas lançadas' }); continue }
    if (n.status === 'DESISTENTE') { fora.push({ nome: e.nome, motivo: 'desistente' }); continue }
    const media = mediaDasUnidades(n, semestral)
    if (media < NOTA_MINIMA) { fora.push({ nome: e.nome, motivo: `média ${media.toFixed(1).replace('.', ',')}: vai ao Conselho em Dependência no TCC (TCC não tem recuperação)` }); continue }
    aprovados.push({ matricula: e.matricula, nome: e.nome, nota: media, criterios: distribuirMedia(media, `${disciplinaId}:${e.matricula}`) })
  }

  const professores = disciplina.usuariosPermitidos.map(u => u.name || u.username)
  // o que já foi digitado (fica no sistema: aparece em qualquer computador, para o professor e para a Direção)
  const [fichaTurma, fichasAlunos] = await Promise.all([
    prisma.fichaTccTurma.findUnique({ where: { disciplinaId } }),
    prisma.fichaTccAluno.findMany({ where: { disciplinaId } }),
  ])
  const salvo = {
    tituloPadrao: fichaTurma?.tituloPadrao ?? TITULO_GENERICO_TCC,
    data: fichaTurma?.dataApresentacao ?? '',
    titulos: Object.fromEntries(fichasAlunos.filter(f => f.titulo).map(f => [f.estudanteId, f.titulo!])),
    orientadores: Object.fromEntries(fichasAlunos.filter(f => f.orientador).map(f => [f.estudanteId, f.orientador!])),
    excluidos: fichasAlunos.filter(f => f.excluido).map(f => f.estudanteId),
  }
  return (
    <FichasTccClient
      disciplinaId={disciplina.id}
      turmaId={disciplina.turma.id}
      turmaNome={disciplina.turma.nome}
      curso={(disciplina.turma.curso ?? '').replace(/^\s*(curso\s+)?t[ée]cnic[oa]\s+em\s+/i, '').trim()}
      orientadorPadrao={professores[0] ?? ''}
      aprovados={aprovados}
      fora={fora}
      salvo={salvo}
    />
  )
}
