// Fichas de Avaliação do TCC (3º ano): uma ficha por aluno aprovado, com a média distribuída nos critérios.
// Acesso: professor vinculado à disciplina, Direção e admin.
import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { canGradeDisciplina } from "@/lib/permissions"
import { ESTUDANTE_ATIVO } from "@/lib/notas-pendentes"
import { aprovadoNaRecuperacao, isTurmaSemestral, mediaDasUnidades, NOTA_MINIMA } from "@/lib/conselho"
import { distribuirMedia, ehTccDoTerceiroAno } from "@/lib/ficha-tcc"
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
  if (!disciplina || !ehTccDoTerceiroAno(disciplina.nome, disciplina.turma.serie)) redirect("/dashboard/notas")
  if (!(await canGradeDisciplina(session.user, disciplinaId))) redirect("/dashboard/notas")

  const semestral = isTurmaSemestral(disciplina.turma.modalidade)
  const estudantes = await prisma.estudante.findMany({
    where: { turmaId: disciplina.turma.id, ...ESTUDANTE_ATIVO },
    select: {
      matricula: true, nome: true,
      notas: {
        where: { disciplinaId },
        select: { nota1: true, nota2: true, nota3: true, notaRecuperacao: true, status: true, isDesistenteUnid1: true, isDesistenteUnid2: true, isDesistenteUnid3: true },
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
    let nota: number | null = null, origem: AlunoFicha['origem'] = 'MEDIA'
    if (media >= NOTA_MINIMA) nota = media
    else if (aprovadoNaRecuperacao(n.notaRecuperacao)) { nota = Math.round(n.notaRecuperacao! * 10) / 10; origem = 'RECUPERACAO' }
    if (nota === null) {
      fora.push({ nome: e.nome, motivo: n.status === 'APROVADO_CONSELHO' ? `aprovado pelo Conselho (média ${media.toFixed(1).replace('.', ',')})` : `média ${media.toFixed(1).replace('.', ',')}${n.notaRecuperacao !== null && n.notaRecuperacao >= 0 ? `, recuperação ${n.notaRecuperacao.toFixed(1).replace('.', ',')}` : ''}` })
      continue
    }
    aprovados.push({ matricula: e.matricula, nome: e.nome, nota, origem, criterios: distribuirMedia(nota, `${disciplinaId}:${e.matricula}`) })
  }

  const professores = disciplina.usuariosPermitidos.map(u => u.name || u.username)
  return (
    <FichasTccClient
      disciplinaId={disciplina.id}
      turmaId={disciplina.turma.id}
      turmaNome={disciplina.turma.nome}
      curso={(disciplina.turma.curso ?? '').replace(/^\s*(curso\s+)?t[ée]cnic[oa]\s+em\s+/i, '').trim()}
      orientadorPadrao={professores[0] ?? ''}
      aprovados={aprovados}
      fora={fora}
    />
  )
}
