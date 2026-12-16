import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import ConselhoClasseClient, { type ItemConselho } from "./ConselhoClasseClient"
import { eventoAta } from "@/lib/permissions"
import { ESTUDANTE_ATIVO } from "@/lib/notas-pendentes"
import { isTurmaSemestral, unidadesFaltando, mediaDasUnidades, infrequenteNaUnidade, unidadesDaTurma } from "@/lib/conselho"

export const metadata = {
  title: 'Áxis - Conselho classe'
}

export const runtime = 'nodejs'

async function getDadosConselho(turmaId: string) {
  const turma = await prisma.turma.findUnique({
    where: { id: turmaId },
    include: {
      disciplinas: {
        select: { id: true, nome: true, usuariosPermitidos: { select: { id: true, name: true } } },
        orderBy: { nome: 'asc' }
      },
      estudantes: {
        where: ESTUDANTE_ATIVO, // removidos na varredura / concluídos não entram no Conselho
        select: {
          matricula: true,
          nome: true,
          notas: { where: { disciplina: { turmaId } } }
        },
        orderBy: { nome: 'asc' }
      }
    }
  })

  if (!turma) return null

  const semestral = isTurmaSemestral(turma.modalidade)

  // Uma linha por aluno × disciplina da turma. Fica de fora só o que já está APROVADO
  // direto; o resto vai para o Conselho — inclusive disciplina sem nenhuma nota lançada
  // (professor esqueceu de lançar), que aparece como "aguardando nota".
  const itens: ItemConselho[] = []
  for (const est of turma.estudantes) {
    for (const disc of turma.disciplinas) {
      const nota = est.notas.find(n => n.disciplinaId === disc.id)
      if (nota?.status === 'APROVADO') continue

      const base = {
        estudanteId: est.matricula,
        estudanteNome: est.nome,
        disciplinaId: disc.id,
        disciplinaNome: disc.nome,
        professores: disc.usuariosPermitidos.map(u => u.name?.trim() || 'Sem nome'),
      }

      if (!nota) {
        itens.push({
          ...base,
          key: `${est.matricula}:${disc.id}`,
          notaId: null,
          nota1: null, nota2: null, nota3: null,
          media: null,
          notaRecuperacao: null,
          status: 'SEM_NOTA',
          unidadesFaltando: unidadesDaTurma(semestral),
          infrequente: [],
        })
        continue
      }

      itens.push({
        ...base,
        key: nota.id,
        notaId: nota.id,
        nota1: nota.nota1, nota2: nota.nota2, nota3: semestral ? null : nota.nota3,
        media: mediaDasUnidades(nota, semestral),
        notaRecuperacao: nota.notaRecuperacao,
        status: nota.status,
        unidadesFaltando: unidadesFaltando(nota, semestral),
        infrequente: unidadesDaTurma(semestral).filter(u => infrequenteNaUnidade(nota, u)),
      })
    }
  }

  // Para a ata: todos os estudantes ativos (inclusive quem já está aprovado em tudo) e os professores da turma
  const estudantesTurma = turma.estudantes.map(e => ({ matricula: e.matricula, nome: e.nome }))
  const porProf = new Map<string, { id: string; nome: string; disciplinas: string[] }>()
  for (const d of turma.disciplinas) for (const u of d.usuariosPermitidos) {
    if (!porProf.has(u.id)) porProf.set(u.id, { id: u.id, nome: u.name?.trim() || 'Sem nome', disciplinas: [] })
    porProf.get(u.id)!.disciplinas.push(d.nome)
  }
  const professoresTurma = [...porProf.values()].sort((a, b) => a.nome.localeCompare(b.nome))

  const disciplinasTurma = turma.disciplinas.map(d => d.nome)

  return { turma, semestral, itens, estudantesTurma, professoresTurma, disciplinasTurma }
}

/** Última alteração do Conselho salva por aluno e na turma (o AuditLog guarda o horário de Brasília) */
async function ultimasGravacoes(turmaId: string) {
  const linhas = await prisma.$queryRaw<{ matricula: string; em: Date; nome: string | null }[]>`
    SELECT DISTINCT ON (n.estudante_id) n.estudante_id AS matricula, a.created_at AS em, u.name AS nome
    FROM audit_logs a
    JOIN notas_finais n ON n.id = a.entity_id
    JOIN disciplinas d ON d.id = n.disciplina_id
    LEFT JOIN users u ON u.id = a.user_id
    WHERE a.entity_type = 'NOTA' AND a.details LIKE '%"context":"CONSELHO"%' AND d.turma_id = ${turmaId}
    ORDER BY n.estudante_id, a.created_at DESC`
  // todos que registraram decisão nesta turma, na ordem em que começaram
  const quem = await prisma.$queryRaw<{ nome: string | null }[]>`
    SELECT u.name AS nome
    FROM audit_logs a
    JOIN notas_finais n ON n.id = a.entity_id
    JOIN disciplinas d ON d.id = n.disciplina_id
    JOIN users u ON u.id = a.user_id
    WHERE a.entity_type = 'NOTA' AND a.details LIKE '%"context":"CONSELHO"%' AND d.turma_id = ${turmaId}
    GROUP BY u.name ORDER BY MIN(a.created_at)`
  const dois = (v: number) => String(v).padStart(2, '0')
  const marca = (r: { em: Date; nome: string | null }) => ({
    em: `${dois(r.em.getUTCDate())}/${dois(r.em.getUTCMonth() + 1)} ${dois(r.em.getUTCHours())}:${dois(r.em.getUTCMinutes())}`,
    por: r.nome?.trim() || null
  })
  const recente = linhas.reduce<(typeof linhas)[number] | null>((m, r) => (!m || r.em > m.em ? r : m), null)
  return { quem: quem.map(q => q.nome?.trim()).filter((n): n is string => !!n), ultima: recente ? marca(recente) : null, porAluno: Object.fromEntries(linhas.map(r => [r.matricula, marca(r)])) }
}

export default async function ConselhoClasseTurmaPage({
  params
}: {
  params: Promise<{ turmaId: string }>
}) {
  const session = await auth()

  if (!session) {
    redirect("/login")
  }

  const { turmaId } = await params

  // Só a Direção/TI ou quem leciona na turma (antes, qualquer professor logado via a turma pelo endereço)
  if (!session.user.isSuperuser && !session.user.isDirecao) {
    const leciona = session.user.isPortalUser ? 0 : await prisma.disciplina.count({
      where: { turmaId, usuariosPermitidos: { some: { id: session.user.id } } }
    })
    if (!leciona) redirect("/dashboard/conselho-classe")
  }

  const data = await getDadosConselho(turmaId)

  if (!data) {
    redirect("/dashboard/conselho-classe")
  }

  const ata = await eventoAta(turmaId)
  const gravacoes = await ultimasGravacoes(turmaId)

  return (
    <ConselhoClasseClient
      turmaId={data.turma.id}
      turmaNome={data.turma.nome}
      turmaCurso={data.turma.curso}
      turmaTurno={data.turma.turno}
      semestral={data.semestral}
      encerrada={data.turma.status === 'ENCERRADA'}
      ehDirecao={!!(session.user.isSuperuser || session.user.isDirecao)}
      usuarioNome={session.user.name ?? undefined}
      estadoAta={ata ? { travada: ata.travada, em: `${String(ata.em.getUTCDate()).padStart(2, '0')}/${String(ata.em.getUTCMonth() + 1).padStart(2, '0')} ${String(ata.em.getUTCHours()).padStart(2, '0')}:${String(ata.em.getUTCMinutes()).padStart(2, '0')}`, por: ata.por } : null}
      itens={data.itens}
      estudantesTurma={data.estudantesTurma}
      professoresTurma={data.professoresTurma}
      disciplinasTurma={data.disciplinasTurma}
      ultimaGravacao={gravacoes.ultima}
      realizadoPor={gravacoes.quem}
      gravadoPorAluno={gravacoes.porAluno}
    />
  )
}
