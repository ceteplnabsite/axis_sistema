// Boletim online: o resultado de um aluno na turma atual (mesma regra da tela de Resultados).
import { prisma } from '@/lib/prisma'
import { assuntoDoBanco, quandoRecuperacao } from '@/lib/recuperacao-assunto'
import { isTurmaSemestral, mediaDasUnidades, situacaoFinal, unidadesDaTurma, unidadesFaltando, type Unidade } from '@/lib/conselho'

export type DisciplinaBoletim = {
  nome: string
  /** null = nenhuma nota lançada pelo professor */
  unidades: { u: Unidade; nota: number | null; infrequente: boolean }[] | null
  media: number | null
  situacao: 'AP' | 'RC' | 'DP' | null
  faltando: Unidade[]
  /** só preenchido quando a situação é RC. assunto '' = professor ainda não informou; data "AAAA-MM-DD" do horário oficial */
  recuperacao: { assunto: string; quando: string | null; data: string | null; orientacoes: string | null } | null
  /** Resultado depois da recuperação e do Conselho (só vem a partir da data de liberação) */
  final: ResultadoFinal | null
}

/** AP aprovado pelas unidades · AR aprovado na recuperação · AC aprovado pelo Conselho · DP dependência ·
 *  CO conservado · RC ainda sem decisão · DE desistente */
export type CodigoFinal = 'AP' | 'AR' | 'AC' | 'DP' | 'CO' | 'RC' | 'DE'
export type ResultadoFinal = {
  codigo: CodigoFinal
  rotulo: string
  /** nota da prova de recuperação (null = não tem); naoRealizou = registrado "NR" */
  rec: number | null
  naoRealizou: boolean
  /** a situação veio de decisão do Conselho (e não só das notas) */
  peloConselho: boolean
  /** recomendação para o aluno (hoje: o que fazer com a Dependência) */
  orientacao: string | null
}

/** Recomendações da Direção para quem ficou em Dependência (resultado de 2026) */
export const ORIENTACAO_DP_TCC = 'Procure a vice-direção a partir de 11/02/2027 para os encaminhamentos devidos.'
export const ORIENTACAO_DP_BASE = 'Aguarde os prazos da Prova Plural, que também começa durante a 1ª unidade de 2027.'
export const ORIENTACAO_DP = 'A dependência acontecerá durante a 1ª unidade de 2027. Procure a vice-direção na segunda semana de fevereiro de 2027.'
const ehTcc = (nome: string) => /^\s*tcc\b/i.test(nome)

/** Disciplinas da base comum (dependência pela Prova Plural). Pelo nome exato: as áreas cadastradas estão incompletas. */
const BASE_COMUM = ['arte', 'biologia', 'educacao fisica', 'filosofia', 'fisica', 'geografia', 'historia', 'ingles',
  'lingua portuguesa', 'matematica', 'quimica', 'sociologia']
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
export const ehDisciplinaDaBase = (nome: string) => BASE_COMUM.includes(semAcento(nome))

export type CategoriaDependencia = 'TCC' | 'BASE' | 'GERAL'

/** Como a DP acontece no ano seguinte: TCC do 2º/3º ano (vice-direção a partir de 11/02), base comum
 *  (Prova Plural) ou geral (1ª unidade). O TCC dos módulos do noturno segue a regra geral. */
export function categoriaDependencia(disciplina: string, serie: string | null): CategoriaDependencia {
  if (ehTcc(disciplina) && ['2', '3'].includes((serie ?? '').trim())) return 'TCC'
  if (ehDisciplinaDaBase(disciplina)) return 'BASE'
  return 'GERAL'
}

export const ORIENTACAO_POR_CATEGORIA: Record<CategoriaDependencia, string> = {
  TCC: ORIENTACAO_DP_TCC, BASE: ORIENTACAO_DP_BASE, GERAL: ORIENTACAO_DP,
}

const orientacaoDependencia = (disciplina: string, serie: string | null) =>
  ORIENTACAO_POR_CATEGORIA[categoriaDependencia(disciplina, serie)]

export const ROTULOS_FINAIS: Record<CodigoFinal, string> = {
  AP: 'Aprovado', AR: 'Aprovado na recuperação', AC: 'Aprovado pelo Conselho', DP: 'Dependência',
  CO: 'Conservado', RC: 'Aguardando o Conselho', DE: 'Desistente',
}

const CODIGO_DO_STATUS: Record<string, CodigoFinal> = {
  APROVADO: 'AP', APROVADO_RECUPERACAO: 'AR', APROVADO_CONSELHO: 'AC', DEPENDENCIA: 'DP',
  CONSERVADO: 'CO', RECUPERACAO: 'RC', DESISTENTE: 'DE',
}

function resultadoFinal(status: string, notaRecuperacao: number | null, situacao: 'AP' | 'RC' | 'DP', disciplina: string, serie: string | null): ResultadoFinal {
  // aprovado pela média das unidades não passa pela recuperação nem pelo Conselho
  const codigo: CodigoFinal = situacao === 'AP' && status !== 'DESISTENTE' ? 'AP' : (CODIGO_DO_STATUS[status] ?? 'RC')
  const naoRealizou = notaRecuperacao === -1
  return {
    codigo, rotulo: ROTULOS_FINAIS[codigo],
    rec: notaRecuperacao !== null && notaRecuperacao >= 0 ? notaRecuperacao : null,
    naoRealizou,
    peloConselho: ['AC', 'CO', 'DE'].includes(codigo) || (codigo === 'DP' && situacao !== 'DP'),
    orientacao: codigo === 'DP' ? orientacaoDependencia(disciplina, serie) : null,
  }
}
export type Boletim = {
  nome: string; turma: string; curso: string | null; turno: string | null; periodo: string
  encerrada: boolean; semestral: boolean; disciplinas: DisciplinaBoletim[]
  /** true = já mostra o resultado depois da recuperação e do Conselho */
  conselho: boolean
}

export const normalizarMatricula = (m: string) => m.replace(/[\s.]/g, '').toUpperCase().slice(0, 30)

export async function boletimDoAluno(matricula: string, opcoes: { conselho?: boolean } = {}): Promise<Boletim | null> {
  const conselho = !!opcoes.conselho
  const e = await prisma.estudante.findUnique({
    where: { matricula },
    select: {
      nome: true,
      turma: { select: { id: true, nome: true, serie: true, curso: true, turno: true, modalidade: true, status: true, createdAt: true, anoLetivo: true,
        disciplinas: { select: { id: true, nome: true, recuperacaoAssunto: true, recuperacaoData: true, recuperacaoOrientacoes: true, recuperacaoAtualizadoEm: true, recuperacaoAtualizadoPor: true }, orderBy: { nome: 'asc' } } } },
      notas: { select: { disciplinaId: true, status: true, notaRecuperacao: true, nota1: true, nota2: true, nota3: true, isDesistenteUnid1: true, isDesistenteUnid2: true, isDesistenteUnid3: true } }
    }
  })
  if (!e) return null
  const t = e.turma
  const semestral = isTurmaSemestral(t.modalidade)
  const notas = new Map(e.notas.map(n => [n.disciplinaId, n]))
  const ano = t.anoLetivo ?? t.createdAt.getFullYear()
  return {
    nome: e.nome, turma: t.nome, curso: t.curso, turno: t.turno,
    periodo: semestral ? `${ano}.${t.createdAt.getMonth() < 6 ? 1 : 2}` : String(ano),
    encerrada: t.status === 'ENCERRADA', semestral, conselho,
    disciplinas: t.disciplinas.map(d => {
      const n = notas.get(d.id)
      if (!n) return { nome: d.nome, unidades: null, media: null, situacao: null, faltando: [], recuperacao: null, final: null }
      const inf = { 1: n.isDesistenteUnid1, 2: n.isDesistenteUnid2, 3: n.isDesistenteUnid3 }
      const val = { 1: n.nota1, 2: n.nota2, 3: n.nota3 }
      const situacao = situacaoFinal(n, semestral, d.nome)
      const a = situacao === 'RC' ? assuntoDoBanco(d) : null
      return {
        nome: d.nome,
        unidades: unidadesDaTurma(semestral).map(u => ({ u, nota: val[u] ?? null, infrequente: !!inf[u] })),
        media: mediaDasUnidades(n, semestral),
        situacao,
        faltando: unidadesFaltando(n, semestral),
        recuperacao: a ? { assunto: a.assunto, quando: quandoRecuperacao(a), data: a.data, orientacoes: a.orientacoes } : null,
        final: conselho ? resultadoFinal(n.status, n.notaRecuperacao, situacao, d.nome, t.serie) : null,
      }
    })
  }
}
