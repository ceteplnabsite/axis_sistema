// Controle das dependências (DP): a tabela `dependencias` guarda uma cópia de cada DP decidida no Conselho,
// para acompanhar no ano seguinte mesmo depois que as turmas do ano forem encerradas/apagadas.
// A cópia é atualizada pelo botão "Atualizar com o Conselho" (pode rodar quantas vezes precisar).
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { categoriaDependencia } from '@/lib/boletim'

export const SITUACOES_DP = ['PENDENTE', 'EM_ANDAMENTO', 'APROVADO', 'REPROVADO'] as const
export type SituacaoDp = typeof SITUACOES_DP[number]

/** Só Direção e admin (não o portal do aluno) */
export async function usuarioDaDirecao() {
  const s = await auth()
  if (!s?.user || s.user.isPortalUser || !(s.user.isSuperuser || s.user.isDirecao)) return null
  return s.user
}

export async function anoLetivoAtual() {
  const c = await prisma.globalConfig.findUnique({ where: { id: 'global' }, select: { anoLetivoAtual: true } })
  return c?.anoLetivoAtual ?? new Date().getFullYear()
}

/** DP já em acompanhamento (alguém mexeu): não some sozinha se o Conselho mudar de ideia */
const temAcompanhamento = (d: { situacao: string; professor: string | null; notaDependencia: number | null; observacao: string | null }) =>
  d.situacao !== 'PENDENTE' || !!d.professor || d.notaDependencia !== null || !!d.observacao

async function notasEmDependencia(ano: number) {
  return prisma.notaFinal.findMany({
    where: { status: 'DEPENDENCIA', disciplina: { turma: { anoLetivo: ano } } },
    select: {
      id: true, nota: true, notaRecuperacao: true, estudanteId: true,
      estudante: { select: { nome: true } },
      disciplina: { select: { nome: true, turma: { select: { id: true, nome: true, serie: true, modalidade: true, turno: true, curso: true } } } },
    },
  })
}

/** O que o botão faria agora: DPs novas no Conselho, DPs que o Conselho tirou (sem/ com acompanhamento) */
export async function diferencasComConselho(ano: number) {
  const [notas, copias] = await Promise.all([
    notasEmDependencia(ano),
    prisma.dependencia.findMany({
      where: { anoOrigem: ano, notaFinalId: { not: null } },
      select: { id: true, notaFinalId: true, situacao: true, professor: true, notaDependencia: true, observacao: true, conselhoMudou: true },
    }),
  ])
  const emDp = new Set(notas.map(n => n.id))
  const copiadas = new Set(copias.map(c => c.notaFinalId))
  const novas = notas.filter(n => !copiadas.has(n.id))
  const saiu = copias.filter(c => !emDp.has(c.notaFinalId!))
  return {
    notas, copias,
    novas,
    remover: saiu.filter(c => !temAcompanhamento(c)),
    marcar: saiu.filter(c => temAcompanhamento(c) && !c.conselhoMudou),
    voltaram: copias.filter(c => c.conselhoMudou && emDp.has(c.notaFinalId!)),
  }
}

/** Traz para a tabela as DPs do Conselho do ano; tira as que o Conselho desfez (ou marca, se já tinham acompanhamento) */
export async function sincronizarComConselho(ano: number, porNome: string | null) {
  const d = await diferencasComConselho(ano)
  const copia = (n: (typeof d.notas)[number]) => {
    const t = n.disciplina.turma
    return {
      matricula: n.estudanteId, nomeEstudante: n.estudante.nome,
      turmaOrigemId: t.id, turmaOrigem: t.nome, serie: t.serie, modalidade: t.modalidade, turno: t.turno, curso: t.curso,
      disciplina: n.disciplina.nome, anoOrigem: ano, media: n.nota, notaRecuperacao: n.notaRecuperacao,
      categoria: categoriaDependencia(n.disciplina.nome, t.serie),
    }
  }
  const ops = [
    ...d.novas.map(n => prisma.dependencia.create({ data: { notaFinalId: n.id, ...copia(n), atualizadoPorNome: porNome } })),
    // as que já existiam: atualiza a cópia (nome, média e recuperação podem ter sido corrigidos)
    ...d.notas.filter(n => d.copias.some(c => c.notaFinalId === n.id)).map(n =>
      prisma.dependencia.update({ where: { notaFinalId: n.id }, data: { ...copia(n), conselhoMudou: false } })),
    ...(d.remover.length ? [prisma.dependencia.deleteMany({ where: { id: { in: d.remover.map(c => c.id) } } })] : []),
    ...(d.marcar.length ? [prisma.dependencia.updateMany({ where: { id: { in: d.marcar.map(c => c.id) } }, data: { conselhoMudou: true } })] : []),
  ]
  await prisma.$transaction(ops)
  return { novas: d.novas.length, removidas: d.remover.length, marcadas: d.marcar.length, total: d.notas.length }
}
