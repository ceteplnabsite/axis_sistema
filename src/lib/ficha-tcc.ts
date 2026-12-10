// Ficha de Avaliação do TCC (3º ano, 4º e 5º módulos): critérios, pesos e a distribuição da média do aluno nos critérios.
// Sem dependências de servidor: usado pela página e pelo componente de impressão.

export const CRITERIOS_TCC = [
  { nome: 'Qualidade do conteúdo e fundamentação teórica', peso: 2 },
  { nome: 'Metodologia e desenvolvimento do trabalho', peso: 2 },
  { nome: 'Organização, estrutura e redação científica', peso: 1 },
  { nome: 'Relevância e originalidade do tema', peso: 2 },
  { nome: 'Qualidade da apresentação oral', peso: 1 },
  { nome: 'Domínio do conteúdo', peso: 2 },
] as const

/** Tema genérico: o TCC do último ano/módulo reúne as atividades práticas do ano. O professor troca o padrão ou o de cada aluno. */
export const TITULO_GENERICO_TCC = 'RELATÓRIO DE ATIVIDADES PRÁTICAS PROFISSIONAIS'

const PESOS = CRITERIOS_TCC.map(c => c.peso)
const SOMA_PESOS = PESOS.reduce((a, b) => a + b, 0)   // 10

/** Séries que têm Ficha de Avaliação do TCC: 3º ano (integrado), 4º e 5º módulos (noturno e vespertino). */
export const SERIES_COM_FICHA_TCC = ['3', '4', '5']

/** A disciplina é o TCC de uma turma com ficha? (no banco aparece "TCC" ou "TCC (Trabalho de Conclusão de Curso)") */
export function temFichaTcc(disciplinaNome: string, serie: string | null | undefined) {
  return /^\s*tcc\b/i.test(disciplinaNome) && SERIES_COM_FICHA_TCC.includes((serie ?? '').trim())
}

/** Gerador pseudoaleatório com semente (a mesma ficha sai igual em toda reimpressão). */
function sorteador(semente: string) {
  let h = 2166136261
  for (let i = 0; i < semente.length; i++) { h ^= semente.charCodeAt(i); h = Math.imul(h, 16777619) }
  return () => {
    h += 0x6d2b79f5
    let t = h
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Distribui a média (0–10, 1 casa) nos critérios, variando em torno dela, de modo que a
 * nota final (média ponderada) seja EXATAMENTE a média. Conta em décimos inteiros.
 * Devolve as notas de cada critério (0–10, 1 casa), na ordem de CRITERIOS_TCC.
 */
export function distribuirMedia(media: number, semente: string, variacao = 1.0): number[] {
  const m = Math.max(0, Math.min(100, Math.round(media * 10)))          // média em décimos
  const alvo = m * SOMA_PESOS                                            // soma ponderada desejada
  const rnd = sorteador(semente)
  const v = Math.round(variacao * 10)
  const t = PESOS.map(() => Math.max(0, Math.min(100, m + Math.round((rnd() * 2 - 1) * v))))
  let soma = t.reduce((s, x, i) => s + x * PESOS[i], 0)
  // acerta a diferença: primeiro nos critérios de peso maior (passos de 2), depois nos de peso 1
  for (let volta = 0; soma !== alvo && volta < 2000; volta++) {
    const falta = alvo - soma
    const dir = falta > 0 ? 1 : -1
    // prefere mexer no critério mais distante da média na direção certa (fica mais natural)
    const candidatos = PESOS.map((p, i) => i)
      .filter(i => PESOS[i] <= Math.abs(falta) && t[i] + dir >= 0 && t[i] + dir <= 100)
      .sort((a, b) => dir * (t[a] - t[b]) || PESOS[b] - PESOS[a])
    if (!candidatos.length) break
    const i = candidatos[0]
    t[i] += dir
    soma += dir * PESOS[i]
  }
  return t.map(x => x / 10)
}

export const notaPonderada = (nota: number, peso: number) => Math.round(nota * 10) * peso / 10
export const notaFinal = (notas: number[]) =>
  Math.round(notas.reduce((s, n, i) => s + Math.round(n * 10) * PESOS[i], 0) / SOMA_PESOS) / 10
