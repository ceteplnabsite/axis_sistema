'use server'

import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canGradeDisciplina, bloqueioPorAta } from '@/lib/permissions'
import { isTurmaSemestral } from '@/lib/conselho'
import { casarNomes, nomeSemLigacoes, nomesDoAluno, normalizarNome, semelhancaComponente } from '@/lib/sigeduc'
import { normalizarMatricula } from '@/lib/boletim'

export type TurmaCandidata = {
  turmaId: string; turma: string; batem: number; totalAxis: number
  disciplinas: { id: string; nome: string; semelhanca: number }[]
}

/**
 * Procura, entre as turmas ativas em que o usuário lança notas, a que tem os mesmos estudantes
 * da tabela do SIGEduc (pelo nome) e, nela, a disciplina mais parecida com o componente.
 */
export async function procurarTurma(nomes: string[], componente: string): Promise<{ candidatas: TurmaCandidata[] } | { erro: string }> {
  const session = await auth()
  if (!session?.user || session.user.isPortalUser) return { erro: 'Não autorizado' }
  const u = session.user
  const chaves = new Set(nomes.slice(0, 300).map(normalizarNome))
  const chaves2 = new Set(nomes.slice(0, 300).map(nomeSemLigacoes))

  const disciplinas = await prisma.disciplina.findMany({
    where: { turma: { status: 'ATIVA' }, ...(u.isSuperuser || u.isDirecao ? {} : { usuariosPermitidos: { some: { id: u.id } } }) },
    select: { id: true, nome: true, turmaId: true }
  })
  const porTurma = new Map<string, { id: string; nome: string }[]>()
  for (const d of disciplinas) porTurma.set(d.turmaId, [...(porTurma.get(d.turmaId) ?? []), { id: d.id, nome: d.nome }])

  const turmas = await prisma.turma.findMany({
    where: { id: { in: [...porTurma.keys()] } },
    select: { id: true, nome: true, estudantes: { select: { matricula: true, nome: true, nomesAlternativos: true } } }
  })
  const candidatas: TurmaCandidata[] = turmas.map(t => ({
    turmaId: t.id, turma: t.nome, totalAxis: t.estudantes.length,
    batem: t.estudantes.filter(e => nomesDoAluno(e).some(n => chaves.has(normalizarNome(n)) || chaves2.has(nomeSemLigacoes(n)))).length,
    disciplinas: (porTurma.get(t.id) ?? [])
      .map(d => ({ ...d, semelhanca: semelhancaComponente(d.nome, componente) }))
      .sort((a, b) => b.semelhanca - a.semelhanca || a.nome.localeCompare(b.nome))
  })).filter(c => c.batem > 0).sort((a, b) => b.batem - a.batem || a.turma.localeCompare(b.turma)).slice(0, 8)
  return { candidatas }
}

export type AlunoAxis = {
  matricula: string; nome: string; nomesAlternativos: string[]
  n1: number | null; n2: number | null; n3: number | null
  inf1: boolean; inf2: boolean; inf3: boolean
  /** para a recuperação: id da nota, status atual e nota de recuperação (-1 = não realizou) */
  notaId: string | null; status: string | null; rec: number | null
}

/** Notas atuais da disciplina no Áxis (para comparar com o SIGEduc) */
export async function notasAtuais(disciplinaId: string): Promise<{ semestral: boolean; turma: string; disciplina: string; encerrada: boolean; alunos: AlunoAxis[] } | { erro: string }> {
  const session = await auth()
  if (!session?.user) return { erro: 'Não autorizado' }
  if (!await canGradeDisciplina(session.user, disciplinaId)) return { erro: 'Você não lança notas nesta disciplina' }
  { const travada = await bloqueioPorAta(session.user, disciplinaId); if (travada) return { erro: travada } }
  const d = await prisma.disciplina.findUnique({
    where: { id: disciplinaId },
    select: { nome: true, turma: { select: { id: true, nome: true, modalidade: true, status: true, estudantes: { select: { matricula: true, nome: true, nomesAlternativos: true }, orderBy: { nome: 'asc' } } } } }
  })
  if (!d) return { erro: 'Disciplina não encontrada' }
  const notas = await prisma.notaFinal.findMany({
    where: { disciplinaId, estudante: { turmaId: d.turma.id } },
    select: { id: true, status: true, notaRecuperacao: true, estudanteId: true, nota1: true, nota2: true, nota3: true, isDesistenteUnid1: true, isDesistenteUnid2: true, isDesistenteUnid3: true }
  })
  const porAluno = new Map(notas.map(n => [n.estudanteId, n]))
  return {
    semestral: isTurmaSemestral(d.turma.modalidade), turma: d.turma.nome, disciplina: d.nome, encerrada: d.turma.status === 'ENCERRADA',
    alunos: d.turma.estudantes.map(e => {
      const n = porAluno.get(e.matricula)
      return { matricula: e.matricula, nome: e.nome, nomesAlternativos: e.nomesAlternativos, n1: n?.nota1 ?? null, n2: n?.nota2 ?? null, n3: n?.nota3 ?? null,
        inf1: !!n?.isDesistenteUnid1, inf2: !!n?.isDesistenteUnid2, inf3: !!n?.isDesistenteUnid3,
        notaId: n?.id ?? null, status: n?.status ?? null, rec: n?.notaRecuperacao ?? null }
    })
  }
}

// ───────── Mudanças de turma (o SIGEduc é soberano) ─────────

export type MudancaEntrada = { matricula: string; nome: string; turmaAtual: string; notasQueVem: number }
export type MudancaSaida = { matricula: string; nome: string }

const EVASAO = 'Transferidos / Evasão'

async function turmaDaDisciplina(disciplinaId: string) {
  const d = await prisma.disciplina.findUnique({
    where: { id: disciplinaId },
    select: { turma: { select: { id: true, nome: true, status: true, anoLetivo: true, cursoId: true, serie: true, disciplinas: { select: { id: true, nome: true } } } } }
  })
  return d?.turma ?? null
}

/** notas do aluno em turmas ATIVAS (período atual) que podem ir para a disciplina de mesmo nome da turma nova */
async function planoDeNotas(matricula: string, alvo: { id: string; disciplinas: { id: string; nome: string }[] }) {
  const notas = await prisma.notaFinal.findMany({
    where: { estudanteId: matricula },
    select: { id: true, disciplinaId: true, disciplina: { select: { nome: true, turmaId: true, turma: { select: { status: true } } } } }
  })
  const jaTem = new Set(notas.filter(n => n.disciplina.turmaId === alvo.id).map(n => n.disciplinaId))
  const destinoPorNome = new Map(alvo.disciplinas.map(d => [normalizarNome(d.nome), d.id]))
  const mover: { notaId: string; para: string }[] = []
  for (const n of notas) {
    if (n.disciplina.turmaId === alvo.id || n.disciplina.turma.status !== 'ATIVA') continue // encerrada = histórico
    const para = destinoPorNome.get(normalizarNome(n.disciplina.nome))
    if (para && !jaTem.has(para)) { mover.push({ notaId: n.id, para }); jaTem.add(para) } // nota que já existe na turma nova fica
  }
  return mover
}

/**
 * Compara a lista do SIGEduc com a escola inteira:
 * - entrar: nome do SIGEduc que não está nesta turma e é UMA única pessoa em outra turma do ano (ou na Evasão);
 * - sair: aluno desta turma que não aparece na lista do SIGEduc (vai para Transferidos / Evasão).
 * Nome repetido/ambíguo nunca entra nem sai sozinho.
 */
export type PlanoMudancas = {
  entrar: MudancaEntrada[]; sair: MudancaSaida[]; duvidas: string[]; naoEncontrados: string[]
  /** a lista parece ser de OUTRA turma: professor não aplica; a Direção só com confirmação */
  suspeita: string | null
  podeConfirmarSuspeita: boolean
}

/**
 * Trava (03/12/2026: uma lista de outra turma mandou 29 alunos da 1TIM2 para a Evasão).
 * Suspeita quando sai ou entra mais de 30% da turma (mínimo 3), ou entra aluno de outro curso/série.
 */
function avaliarSuspeita(alvo: { nome: string; cursoId: string | null; serie: string | null }, totalTurma: number,
  sair: number, entrar: { turma: { nome: string; cursoId: string | null; serie: string | null } }[]): string | null {
  const limite = Math.max(3, Math.ceil(totalTurma * 0.3))
  const deOutroCurso = entrar.filter(e => e.turma.nome !== EVASAO && (e.turma.cursoId !== alvo.cursoId || e.turma.serie !== alvo.serie))
  const motivos: string[] = []
  if (sair > limite) motivos.push(`${sair} de ${totalTurma} estudantes sairiam da turma`)
  if (entrar.length > limite) motivos.push(`${entrar.length} estudantes viriam de outras turmas`)
  if (deOutroCurso.length) motivos.push(`${deOutroCurso.length} viria(m) de outro curso ou série (${[...new Set(deOutroCurso.map(e => e.turma.nome))].join(', ')})`)
  if (!motivos.length) return null
  return `Esta lista parece ser de outra turma, não da ${alvo.nome}: ${motivos.join('; ')}. Confira no SIGEduc se abriu a turma certa.`
}
const ehGestao = (u: { isSuperuser?: boolean | null; isDirecao?: boolean | null }) => !!(u.isSuperuser || u.isDirecao)

export async function planejarMudancasTurma(disciplinaId: string, nomesSigeduc: string[]): Promise<PlanoMudancas | { erro: string }> {
  const session = await auth()
  if (!session?.user) return { erro: 'Não autorizado' }
  if (!await canGradeDisciplina(session.user, disciplinaId)) return { erro: 'Você não lança notas nesta disciplina' }
  { const travada = await bloqueioPorAta(session.user, disciplinaId); if (travada) return { erro: travada } }
  const alvo = await turmaDaDisciplina(disciplinaId)
  if (!alvo) return { erro: 'Turma não encontrada' }
  if (alvo.status === 'ENCERRADA') return { entrar: [], sair: [], duvidas: [], naoEncontrados: [], suspeita: null, podeConfirmarSuspeita: false }

  const nomes = [...new Set(nomesSigeduc.slice(0, 300))]
  const daTurma = await prisma.estudante.findMany({ where: { turmaId: alvo.id }, select: { matricula: true, nome: true, nomesAlternativos: true } })
  const casados = casarNomes(nomes, daTurma)
  const naoAchados = nomes.filter(n => casados.get(n) === null)

  // quem sai: aluno desta turma que não tem nenhum nome parecido na lista do SIGEduc
  const chaves = new Set(nomes.flatMap(n => [normalizarNome(n), nomeSemLigacoes(n)]))
  const usados = new Set([...casados.values()].flatMap(v => (v && 'matricula' in v ? [v.matricula] : [])))
  const sair = daTurma.filter(a => !usados.has(a.matricula) && !nomesDoAluno(a).some(n => chaves.has(normalizarNome(n)) || chaves.has(nomeSemLigacoes(n))))

  // quem entra: procura na escola (turmas do ano letivo + Evasão), fora desta turma
  const entrar: MudancaEntrada[] = [], duvidas: string[] = [], naoEncontrados: string[] = []
  const turmasDeQuemEntra: { turma: { nome: string; cursoId: string | null; serie: string | null } }[] = []
  if (naoAchados.length) {
    const escola = await prisma.estudante.findMany({
      where: { turmaId: { not: alvo.id }, turma: { OR: [{ anoLetivo: alvo.anoLetivo ?? undefined }, { nome: EVASAO }] } },
      select: { matricula: true, nome: true, nomesAlternativos: true, turma: { select: { nome: true, cursoId: true, serie: true } } }
    })
    const naEscola = casarNomes(naoAchados, escola)
    const porMat = new Map(escola.map(e => [e.matricula, e]))
    for (const n of naoAchados) {
      const r = naEscola.get(n)
      if (r && 'matricula' in r) {
        const e = porMat.get(r.matricula)!
        entrar.push({ matricula: e.matricula, nome: e.nome, turmaAtual: e.turma.nome, notasQueVem: (await planoDeNotas(e.matricula, alvo)).length })
        turmasDeQuemEntra.push({ turma: e.turma })
      } else if (r && 'ambiguo' in r) duvidas.push(n)
      else naoEncontrados.push(n)
    }
  }
  const suspeita = avaliarSuspeita(alvo, daTurma.length, sair.length, turmasDeQuemEntra)
  return { entrar, sair: sair.map(a => ({ matricula: a.matricula, nome: a.nome })), duvidas, naoEncontrados, suspeita, podeConfirmarSuspeita: ehGestao(session.user) }
}

/** Aplica as mudanças de turma (confirmadas pelo professor na prévia). Tudo numa transação, com auditoria. */
export async function aplicarMudancasTurma(disciplinaId: string, entrar: string[], sair: string[], confirmarSuspeita = false): Promise<{ ok: true; entraram: number; sairam: number; notasMovidas: number } | { erro: string }> {
  const session = await auth()
  if (!session?.user) return { erro: 'Não autorizado' }
  if (!await canGradeDisciplina(session.user, disciplinaId)) return { erro: 'Você não lança notas nesta disciplina' }
  { const travada = await bloqueioPorAta(session.user, disciplinaId); if (travada) return { erro: travada } }
  const alvo = await turmaDaDisciplina(disciplinaId)
  if (!alvo || alvo.status === 'ENCERRADA') return { erro: 'Turma não encontrada ou encerrada' }

  // confere de novo no servidor (o que chegou do navegador não basta)
  const plano = await prisma.estudante.findMany({ where: { matricula: { in: [...entrar, ...sair] } }, select: { matricula: true, nome: true, turmaId: true, turma: { select: { nome: true, cursoId: true, serie: true } } } })
  const porMat = new Map(plano.map(e => [e.matricula, e]))
  if (entrar.some(m => !porMat.has(m) || porMat.get(m)!.turmaId === alvo.id)) return { erro: 'A lista mudou desde a prévia. Recarregue e confira de novo.' }
  if (sair.some(m => porMat.get(m)?.turmaId !== alvo.id)) return { erro: 'A lista mudou desde a prévia. Recarregue e confira de novo.' }

  // trava: lista com cara de ser de outra turma (conferida de novo aqui, não vale o que veio do navegador)
  const totalTurma = await prisma.estudante.count({ where: { turmaId: alvo.id } })
  const suspeita = avaliarSuspeita(alvo, totalTurma, sair.length, entrar.map(m => ({ turma: porMat.get(m)!.turma })))
  if (suspeita && !ehGestao(session.user)) return { erro: `${suspeita} Nada foi alterado. Se a lista estiver certa, peça à Direção para aplicar.` }
  if (suspeita && !confirmarSuspeita) return { erro: `${suspeita} Nada foi alterado.` }

  let evasao = await prisma.turma.findFirst({ where: { nome: EVASAO }, select: { id: true } })
  if (!evasao && sair.length) evasao = await prisma.turma.create({ data: { nome: EVASAO, anoLetivo: alvo.anoLetivo }, select: { id: true } })

  const movimentos = await Promise.all(entrar.map(async m => ({ m, notas: await planoDeNotas(m, alvo) })))
  const notasMovidas = movimentos.reduce((s, x) => s + x.notas.length, 0)

  await prisma.$transaction([
    ...entrar.map(m => prisma.estudante.update({ where: { matricula: m }, data: { turmaId: alvo.id, turmaAnteriorId: porMat.get(m)!.turmaId, status: 'ATIVO' } })),
    ...movimentos.flatMap(x => x.notas.map(n => prisma.notaFinal.update({ where: { id: n.notaId }, data: { disciplinaId: n.para } }))),
    ...(sair.length ? [prisma.estudante.updateMany({ where: { matricula: { in: sair }, turmaId: alvo.id }, data: { turmaId: evasao!.id, turmaAnteriorId: alvo.id, status: 'REMOVIDO_VIA_VARREDURA' } })] : []),
    prisma.auditLog.createMany({ data: [
      ...movimentos.map(x => ({ userId: session.user.id, entityType: 'ESTUDANTE', entityId: x.m, action: 'UPDATE',
        details: JSON.stringify({ acao: 'SIGEDUC_ENTRAR_TURMA', de: porMat.get(x.m)!.turma.nome, para: alvo.nome, notasMovidas: x.notas.length, origem: 'importação SIGEduc', ...(suspeita ? { confirmadoPelaDirecaoApesarDe: suspeita } : {}) }) })),
      ...sair.map(m => ({ userId: session.user.id, entityType: 'ESTUDANTE', entityId: m, action: 'UPDATE',
        details: JSON.stringify({ acao: 'SIGEDUC_SAIR_PARA_EVASAO', de: alvo.nome, para: EVASAO, origem: 'importação SIGEduc', ...(suspeita ? { confirmadoPelaDirecaoApesarDe: suspeita } : {}) }) })),
    ] }),
  ])
  return { ok: true, entraram: entrar.length, sairam: sair.length, notasMovidas }
}

// ───────── Estudante do SIGEduc que o Áxis não reconheceu: o professor informa a matrícula ─────────

export type ResultadoMatricula =
  | { tipo: 'novo'; matricula: string }
  | { tipo: 'existe'; matricula: string; nome: string; turma: string; nestaTurma: boolean; naEvasao: boolean; notasQueVem: number }

const limparNomeSigeduc = (n: string) => n.replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 150)

function validarMatricula(m: string) {
  const mat = normalizarMatricula(m)
  return /^\d{4,20}$/.test(mat) ? mat : null
}

/** 1º passo (só consulta): a matrícula digitada já existe no Áxis? Se sim, mostra quem é para o professor confirmar. */
export async function verificarMatricula(disciplinaId: string, matricula: string): Promise<ResultadoMatricula | { erro: string }> {
  const session = await auth()
  if (!session?.user) return { erro: 'Não autorizado' }
  if (!await canGradeDisciplina(session.user, disciplinaId)) return { erro: 'Você não lança notas nesta disciplina' }
  { const travada = await bloqueioPorAta(session.user, disciplinaId); if (travada) return { erro: travada } }
  const mat = validarMatricula(matricula)
  if (!mat) return { erro: 'Matrícula inválida: digite só os números (como aparece na lista de assinatura do SIGEduc).' }
  const alvo = await turmaDaDisciplina(disciplinaId)
  if (!alvo || alvo.status === 'ENCERRADA') return { erro: 'Turma não encontrada ou encerrada' }
  const e = await prisma.estudante.findUnique({ where: { matricula: mat }, select: { matricula: true, nome: true, turmaId: true, turma: { select: { nome: true } } } })
  if (!e) return { tipo: 'novo', matricula: mat }
  return {
    tipo: 'existe', matricula: e.matricula, nome: e.nome, turma: e.turma.nome,
    nestaTurma: e.turmaId === alvo.id, naEvasao: e.turma.nome === EVASAO,
    notasQueVem: e.turmaId === alvo.id ? 0 : (await planoDeNotas(e.matricula, alvo)).length
  }
}

/**
 * 2º passo (grava): matrícula nova → cadastra o estudante nesta turma com o nome do SIGEduc.
 * Matrícula que já existe → é a mesma pessoa. Se trocou de nome (usarNomeSigeduc), o Áxis passa a usar
 * o nome do SIGEduc e o anterior vira "outro nome"; se usa nome social no Áxis, mantém o nome do Áxis e
 * guarda o do SIGEduc como "outro nome" (nunca exibido). Se estiver em outra turma, traz para esta com as notas.
 */
export async function identificarEstudante(disciplinaId: string, nomeSigeduc: string, matricula: string, usarNomeSigeduc = true): Promise<{ ok: true; mensagem: string } | { erro: string }> {
  const session = await auth()
  if (!session?.user) return { erro: 'Não autorizado' }
  if (!await canGradeDisciplina(session.user, disciplinaId)) return { erro: 'Você não lança notas nesta disciplina' }
  { const travada = await bloqueioPorAta(session.user, disciplinaId); if (travada) return { erro: travada } }
  const mat = validarMatricula(matricula)
  const nome = limparNomeSigeduc(nomeSigeduc)
  if (!mat) return { erro: 'Matrícula inválida' }
  if (nome.length < 3) return { erro: 'Nome inválido' }
  const alvo = await turmaDaDisciplina(disciplinaId)
  if (!alvo || alvo.status === 'ENCERRADA') return { erro: 'Turma não encontrada ou encerrada' }

  const e = await prisma.estudante.findUnique({ where: { matricula: mat }, select: { matricula: true, nome: true, nomesAlternativos: true, turmaId: true, turma: { select: { nome: true } } } })

  if (!e) {
    await prisma.$transaction([
      prisma.estudante.create({ data: { matricula: mat, nome, turmaId: alvo.id, status: 'ATIVO' } }),
      prisma.auditLog.create({ data: { userId: session.user.id, entityType: 'ESTUDANTE', entityId: mat, action: 'CREATE',
        details: JSON.stringify({ acao: 'SIGEDUC_CADASTRAR_ESTUDANTE', nome, turma: alvo.nome, origem: 'importação SIGEduc' }) } }),
    ])
    return { ok: true, mensagem: `${nome} cadastrado(a) em ${alvo.nome} (matrícula ${mat}).` }
  }

  const nomeDiferente = normalizarNome(e.nome) !== normalizarNome(nome)
  const trocarNome = usarNomeSigeduc && nomeDiferente
  // outros nomes = todos os nomes conhecidos menos o que fica sendo exibido
  const nomeFinal = trocarNome ? nome : e.nome
  const vistos = new Set([normalizarNome(nomeFinal)])
  const outros: string[] = []
  for (const n of [...e.nomesAlternativos, e.nome, nome]) {
    const k = normalizarNome(n)
    if (!vistos.has(k)) { vistos.add(k); outros.push(n) }
  }
  const mover = e.turmaId !== alvo.id
  const notas = mover ? await planoDeNotas(e.matricula, alvo) : []
  await prisma.$transaction([
    prisma.estudante.update({ where: { matricula: e.matricula }, data: {
      nome: nomeFinal,
      nomesAlternativos: outros.slice(0, 10),
      ...(mover ? { turmaId: alvo.id, turmaAnteriorId: e.turmaId, status: 'ATIVO' } : {})
    } }),
    ...notas.map(n => prisma.notaFinal.update({ where: { id: n.notaId }, data: { disciplinaId: n.para } })),
    prisma.auditLog.create({ data: { userId: session.user.id, entityType: 'ESTUDANTE', entityId: e.matricula, action: 'UPDATE',
      details: JSON.stringify({ acao: 'SIGEDUC_IDENTIFICAR_ESTUDANTE', nomeAtualizadoPeloSigeduc: trocarNome, outrosNomes: outros.length,
        ...(mover ? { de: e.turma.nome, para: alvo.nome, notasMovidas: notas.length } : {}), origem: 'importação SIGEduc' }) } }),
  ])
  return { ok: true, mensagem: `${nomeFinal} identificado(a)${trocarNome ? ' (nome atualizado conforme o SIGEduc)' : ''}${mover ? ` e trazido(a) de ${e.turma.nome} para ${alvo.nome}${notas.length ? ` com ${notas.length} nota(s)` : ''}` : ''}. Nas próximas importações o Áxis já reconhece.` }
}

// ───────── Nota alterada no SIGEduc por outra pessoa (o professor marca; aparece no Conselho) ─────────

export type AlertaMarcado = { matricula: string; unidade: number }

/** Alertas ainda abertos desta disciplina (para a tela mostrar o que já foi marcado) */
export async function alertasAbertos(disciplinaId: string): Promise<AlertaMarcado[] | { erro: string }> {
  const session = await auth()
  if (!session?.user) return { erro: 'Não autorizado' }
  if (!await canGradeDisciplina(session.user, disciplinaId)) return { erro: 'Você não lança notas nesta disciplina' }
  { const travada = await bloqueioPorAta(session.user, disciplinaId); if (travada) return { erro: travada } }
  const r = await prisma.alertaNotaSigeduc.findMany({ where: { disciplinaId, resolvidoEm: null }, select: { estudanteId: true, unidade: true } })
  return r.map(a => ({ matricula: a.estudanteId, unidade: a.unidade }))
}

/** O professor informa: esta nota foi alterada no SIGEduc e não foi ele. Não mexe em nenhuma nota. */
export async function marcarNotaAlterada(disciplinaId: string, matricula: string, unidade: number, notaAxis: number | null, notaSigeduc: number | null): Promise<{ ok: true } | { erro: string }> {
  const session = await auth()
  if (!session?.user) return { erro: 'Não autorizado' }
  if (!await canGradeDisciplina(session.user, disciplinaId)) return { erro: 'Você não lança notas nesta disciplina' }
  { const travada = await bloqueioPorAta(session.user, disciplinaId); if (travada) return { erro: travada } }
  if (![1, 2, 3].includes(unidade)) return { erro: 'Unidade inválida' }
  const ok = (v: number | null) => v === null || (typeof v === 'number' && v >= 0 && v <= 10)
  if (!ok(notaAxis) || !ok(notaSigeduc)) return { erro: 'Nota inválida' }
  const d = await prisma.disciplina.findUnique({ where: { id: disciplinaId }, select: { turmaId: true, nome: true } })
  const e = await prisma.estudante.findUnique({ where: { matricula }, select: { turmaId: true } })
  if (!d || !e || e.turmaId !== d.turmaId) return { erro: 'Estudante não está nesta turma' }

  const aberto = await prisma.alertaNotaSigeduc.findFirst({ where: { estudanteId: matricula, disciplinaId, unidade, resolvidoEm: null }, select: { id: true } })
  if (aberto) return { ok: true }
  const a = await prisma.alertaNotaSigeduc.create({ data: {
    estudanteId: matricula, disciplinaId, unidade, notaAxis, notaSigeduc,
    informadoPorId: session.user.id, informadoPorNome: session.user.name ?? null
  } })
  await prisma.auditLog.create({ data: { userId: session.user.id, entityType: 'NOTA', entityId: a.id, action: 'CREATE',
    details: JSON.stringify({ acao: 'NOTA_ALTERADA_NO_SIGEDUC', estudante: matricula, disciplina: d.nome, unidade, notaAxis, notaSigeduc }) } })
  return { ok: true }
}

/** Desfaz a marcação (só quem marcou, ou a Direção, e só enquanto o alerta não foi conferido). */
export async function desmarcarNotaAlterada(disciplinaId: string, matricula: string, unidade: number): Promise<{ ok: true } | { erro: string }> {
  const session = await auth()
  if (!session?.user) return { erro: 'Não autorizado' }
  if (!await canGradeDisciplina(session.user, disciplinaId)) return { erro: 'Você não lança notas nesta disciplina' }
  { const travada = await bloqueioPorAta(session.user, disciplinaId); if (travada) return { erro: travada } }
  const gestao = session.user.isSuperuser || session.user.isDirecao
  const abertos = await prisma.alertaNotaSigeduc.findMany({ where: { estudanteId: matricula, disciplinaId, unidade, resolvidoEm: null }, select: { id: true, informadoPorId: true } })
  const meus = abertos.filter(a => gestao || a.informadoPorId === session.user.id)
  if (!meus.length) return { erro: abertos.length ? 'Só quem marcou (ou a Direção) pode desfazer.' : 'Não há marcação para desfazer.' }
  await prisma.$transaction([
    prisma.alertaNotaSigeduc.deleteMany({ where: { id: { in: meus.map(a => a.id) } } }),
    prisma.auditLog.create({ data: { userId: session.user.id, entityType: 'NOTA', entityId: meus[0].id, action: 'DELETE',
      details: JSON.stringify({ acao: 'NOTA_ALTERADA_NO_SIGEDUC_DESFEITA', estudante: matricula, disciplinaId, unidade }) } }),
  ])
  return { ok: true }
}
