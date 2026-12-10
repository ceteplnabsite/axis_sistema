// Regras do Conselho de Classe / Recuperação — fonte única usada pela tela e pelas APIs.
// (Sem dependências de servidor: também é importado por componentes client.)

export const NOTA_MINIMA = 5

/**
 * Disciplinas SEM recuperação (regra da escola): o TCC. Média abaixo de 5 vai direto para
 * Dependência; não há nota de recuperação nem outra decisão do Conselho.
 * No banco aparece "TCC" ou "TCC (Trabalho de Conclusão de Curso)".
 */
export function semRecuperacao(disciplinaNome?: string | null) {
  return /^\s*tcc\b/i.test(disciplinaNome ?? '')
}

/** Status que o Conselho pode gravar (RECUPERACAO = desfazer uma decisão) */
export const STATUS_DECISAO_CONSELHO = ['APROVADO_RECUPERACAO', 'APROVADO_CONSELHO', 'DEPENDENCIA', 'CONSERVADO', 'RECUPERACAO', 'DESISTENTE'] as const

export function isTurmaSemestral(modalidade?: string | null) {
  return modalidade === 'PROEJA' || modalidade === 'SUBSEQUENTE' || modalidade === 'PROSUB'
}

type NotasUnidades = {
  nota1?: number | null; nota2?: number | null; nota3?: number | null
  isDesistenteUnid1?: boolean; isDesistenteUnid2?: boolean; isDesistenteUnid3?: boolean
}

export type Unidade = 1 | 2 | 3
const NOTA_KEY = { 1: 'nota1', 2: 'nota2', 3: 'nota3' } as const
const INF_KEY = { 1: 'isDesistenteUnid1', 2: 'isDesistenteUnid2', 3: 'isDesistenteUnid3' } as const

export const unidadesDaTurma = (semestral: boolean): Unidade[] => (semestral ? [1, 2] : [1, 2, 3])
export const notaDaUnidade = (n: NotasUnidades, u: Unidade) => n[NOTA_KEY[u]] ?? null
export const infrequenteNaUnidade = (n: NotasUnidades, u: Unidade) => !!n[INF_KEY[u]]

/** Unidades ainda sem nota (unidade marcada como infrequente conta como lançada) */
export function unidadesFaltando(n: NotasUnidades, semestral: boolean): Unidade[] {
  return unidadesDaTurma(semestral).filter(u => notaDaUnidade(n, u) === null && !infrequenteNaUnidade(n, u))
}

/**
 * Média das unidades com 1 casa, arredondando a metade para cima (4,95 → 5,0).
 * Unidade sem nota vale 0. A conta é feita em décimos inteiros: em ponto flutuante,
 * (4,6 + 5,3) / 2 dava 4,9499… e arredondava para 4,9.
 */
export function mediaExata(notas: (number | null | undefined)[]): number {
  const decimos = notas.reduce<number>((s, x) => s + Math.round((x ?? 0) * 10), 0)
  return Math.round(decimos / notas.length) / 10
}

/** Média das unidades da turma (unidade sem nota ou infrequente sem nota vale 0) */
export function mediaDasUnidades(n: NotasUnidades, semestral: boolean): number {
  return mediaExata(semestral ? [n.nota1, n.nota2] : [n.nota1, n.nota2, n.nota3])
}

/**
 * Status automático depois de lançar as unidades (regra da escola, nov/2026):
 * média das unidades da turma (3 no regular, 2 no semestral; unidade sem nota vale 0)
 * ≥ 5 → APROVADO, mesmo que ainda falte unidade; abaixo de 5 → RECUPERACAO
 * (ou DEPENDENCIA, nas disciplinas sem recuperação — o TCC).
 */
export function statusPelasUnidades(n: NotasUnidades, semestral: boolean, disciplinaNome?: string | null): 'APROVADO' | 'RECUPERACAO' | 'DEPENDENCIA' {
  if (mediaDasUnidades(n, semestral) >= NOTA_MINIMA) return 'APROVADO'
  return semRecuperacao(disciplinaNome) ? 'DEPENDENCIA' : 'RECUPERACAO'
}

/** Decisões do Conselho que um novo lançamento não pode desfazer sozinho */
export const STATUS_PROTEGIDOS = ['APROVADO_RECUPERACAO', 'APROVADO_CONSELHO', 'DEPENDENCIA', 'CONSERVADO', 'DESISTENTE'] as const
export const statusProtegido = (s?: string | null) => !!s && (STATUS_PROTEGIDOS as readonly string[]).includes(s)

/** Regra da escola: recuperação ≥ 5 aprova (-1 = não realizou) */
export function aprovadoNaRecuperacao(notaRecuperacao?: number | null) {
  return notaRecuperacao !== null && notaRecuperacao !== undefined && notaRecuperacao >= NOTA_MINIMA
}

/** Situação de uma disciplina em Resultados (tela e PDF): só AP ou RC */
export type SituacaoFinal = 'AP' | 'RC' | 'DP'

export const SITUACOES_FINAIS: Record<SituacaoFinal, string> = { AP: 'Aprovado', RC: 'Recuperação', DP: 'Dependência' }

/**
 * Resultados mostra quem vai para a recuperação: pela média (unidade sem nota conta 0),
 * ≥ 5 é AP e abaixo é RC, mesmo faltando nota. Decisões do Conselho (AR, AC, DP, CO,
 * desistente) ficam só na tela do Conselho. A unidade que falta é avisada à parte.
 */
export function situacaoFinal(n: NotasUnidades, semestral: boolean, disciplinaNome?: string | null): SituacaoFinal {
  if (mediaDasUnidades(n, semestral) >= NOTA_MINIMA) return 'AP'
  return semRecuperacao(disciplinaNome) ? 'DP' : 'RC'
}

/** Texto curto das unidades sem nota, ex.: "U3" ou "U1 U2" ('' se nada falta) */
export function rotuloFaltando(n: NotasUnidades, semestral: boolean) {
  return unidadesFaltando(n, semestral).map(u => `U${u}`).join(' ')
}

/**
 * Status para os boletins da Direção (tela e PDF). Decisões do Conselho/recuperação valem como estão;
 * fora isso vale a média (unidade sem nota conta 0): ≥ 5 já é Aprovado, mesmo faltando unidade
 * (nota lançada depois só aumenta a média). Abaixo de 5 com unidade faltando é Recuperação provisória.
 * (DESISTENTE também segue a média, como o boletim já fazia.)
 */
export function statusParaBoletim(n: NotasUnidades & { status?: string | null }, semestral: boolean) {
  const faltando = unidadesFaltando(n, semestral)
  if (statusProtegido(n.status) && n.status !== 'DESISTENTE') return { status: n.status as string, provisorio: false, faltando }
  const aprovado = mediaDasUnidades(n, semestral) >= NOTA_MINIMA
  return { status: aprovado ? 'APROVADO' : 'RECUPERACAO', provisorio: !aprovado && faltando.length > 0, faltando }
}
