import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { StatusNota } from '@prisma/client'
import { canGradeDisciplina, bloqueioPorAta } from '@/lib/permissions'
import { semRecuperacao, STATUS_DECISAO_CONSELHO, aprovadoNaRecuperacao, isTurmaSemestral, unidadesFaltando } from '@/lib/conselho'

export const runtime = 'nodejs'

class ErroValidacao extends Error {
  constructor(public status: number, message: string) { super(message) }
}

const buscarNota = (id: string) => prisma.notaFinal.findUnique({
  where: { id },
  include: {
    estudante: { select: { nome: true } },
    disciplina: { select: { nome: true, turmaId: true, turma: { select: { status: true, modalidade: true } } } }
  }
})

type Decisao = { notaId: string; novoStatus: string; novaNotaRec?: number | null }

export async function POST(request: NextRequest) {
  try {
    const session = await auth()

    if (!session) {
      return NextResponse.json({ message: 'Não autorizado' }, { status: 401 })
    }

    const { decisoes } = await request.json() as { decisoes: Decisao[] }

    if (!Array.isArray(decisoes) || decisoes.length === 0) {
      return NextResponse.json({ message: 'Dados inválidos' }, { status: 400 })
    }

    // Verificar se o usuário da sessão ainda existe no banco
    const dbUser = await prisma.user.findFirst({
      where: {
        OR: [
          { id: session.user.id },
          { email: session.user.email || "" },
          { username: session.user.name || "" }
        ].filter(v => Object.values(v)[0] !== "")
      },
      select: { id: true }
    })
    if (!dbUser) {
      return NextResponse.json({ message: 'Sessão expirada ou usuário não encontrado. Por favor, saia e entre novamente no sistema.' }, { status: 401 })
    }
    const userId = dbUser.id

    // ── 1. Valida TODAS as decisões antes de gravar qualquer coisa ──
    type NotaComTurma = NonNullable<Awaited<ReturnType<typeof buscarNota>>>
    const validadas: { notaOriginal: NotaComTurma; status: StatusNota; rec: number | null; alvo: string }[] = []
    for (const d of decisoes) {
      if (!d || typeof d.notaId !== 'string') throw new ErroValidacao(400, 'Dados inválidos')
      const notaOriginal = await buscarNota(d.notaId)
      if (!notaOriginal) throw new ErroValidacao(404, `Nota ${d.notaId} não encontrada`)

      const alvo = `${notaOriginal.estudante.nome} / ${notaOriginal.disciplina.nome}`

      if (!(await canGradeDisciplina(session.user, notaOriginal.disciplinaId))) {
        throw new ErroValidacao(403, `Sem permissão para registrar decisão de conselho em ${notaOriginal.disciplina.nome}`)
      }
      const travada = await bloqueioPorAta(session.user, notaOriginal.disciplinaId)
      if (travada) throw new ErroValidacao(403, travada)
      if (notaOriginal.disciplina.turma.status === 'ENCERRADA') {
        throw new ErroValidacao(403, 'Turma encerrada — não é possível registrar decisões de conselho')
      }

      const faltando = unidadesFaltando(notaOriginal, isTurmaSemestral(notaOriginal.disciplina.turma.modalidade))
      // Sem nota lançada só cabe Conservado (decisão do aluno inteiro; a nota fica em branco) ou desfazê-lo
      const semNotaOk = d.novoStatus === 'CONSERVADO' || (notaOriginal.status === 'CONSERVADO' && d.novoStatus === 'RECUPERACAO')
      if (faltando.length && !semNotaOk) {
        throw new ErroValidacao(409, `${alvo}: falta lançar a nota da ${faltando.map(u => `${u}ª`).join(' e ')} unidade — o Conselho só decide com todas as notas lançadas`)
      }

      if (!(STATUS_DECISAO_CONSELHO as readonly string[]).includes(d.novoStatus)) {
        throw new ErroValidacao(400, `Decisão inválida: ${d.novoStatus}`)
      }

      // Aprovado pelas unidades não passa pelo Conselho (nem recebe recuperação)
      if (notaOriginal.status === 'APROVADO') {
        throw new ErroValidacao(409, `${alvo}: já está aprovado(a) pelas unidades e não recebe decisão do Conselho. Atualize a página.`)
      }

      const rec = d.novaNotaRec !== undefined ? d.novaNotaRec : notaOriginal.notaRecuperacao
      if (rec !== null && (typeof rec !== 'number' || !Number.isFinite(rec) || (rec !== -1 && (rec < 0 || rec > 10)))) {
        throw new ErroValidacao(400, `${alvo}: nota de recuperação inválida — use um número de 0 a 10 (ou NR para "não realizou")`)
      }

      // Conservado vale para o aluno inteiro (conferido adiante, para todas as disciplinas dele): vale também no TCC
      // e prevalece sobre "Aprovado na Recuperação"; a nota de recuperação digitada continua guardada
      if (d.novoStatus === 'CONSERVADO') {
        validadas.push({ notaOriginal, status: 'CONSERVADO', rec: semRecuperacao(notaOriginal.disciplina.nome) ? null : rec ?? null, alvo })
        continue
      }

      // TCC não tem recuperação: com média abaixo de 5 fica em Dependência (o Conselho não muda isso)
      if (semRecuperacao(notaOriginal.disciplina.nome)) {
        if (!['DEPENDENCIA', 'DESISTENTE'].includes(d.novoStatus) || (d.novaNotaRec !== undefined && d.novaNotaRec !== null)) {
          throw new ErroValidacao(400, `${alvo}: TCC não tem recuperação; com média abaixo de 5 fica em Dependência`)
        }
        validadas.push({ notaOriginal, status: d.novoStatus as StatusNota, rec: null, alvo })
        continue
      }

      // Regra da escola: recuperação ≥ 5 aprova; abaixo disso não existe "aprovado na recuperação"
      let status = d.novoStatus as StatusNota
      if (aprovadoNaRecuperacao(rec)) status = 'APROVADO_RECUPERACAO'
      else if (status === 'APROVADO_RECUPERACAO') {
        throw new ErroValidacao(400, `${alvo}: "Aprovado na Recuperação" exige nota de recuperação a partir de 5`)
      }

      validadas.push({ notaOriginal, status, rec: rec ?? null, alvo })
    }

    // ── 1b. Conservado vale para o aluno inteiro: ou todas as disciplinas dele que passam pelo Conselho ficam
    //        Conservado, ou nenhuma (não existe aluno conservado com Dependência em outra disciplina) ──
    const porAluno = new Map<string, typeof validadas>()
    for (const v of validadas) porAluno.set(v.notaOriginal.estudanteId, [...(porAluno.get(v.notaOriginal.estudanteId) ?? []), v])
    for (const [estudanteId, doAluno] of porAluno) {
      const turmaId = doAluno[0].notaOriginal.disciplina.turmaId
      const gravadas = await prisma.notaFinal.findMany({
        where: { estudanteId, disciplina: { turmaId } },
        select: { id: true, status: true, nota1: true, nota2: true, nota3: true, isDesistenteUnid1: true, isDesistenteUnid2: true, isDesistenteUnid3: true, disciplina: { select: { nome: true, turma: { select: { modalidade: true } } } } }
      })
      const novoStatus = new Map(doAluno.map(v => [v.notaOriginal.id, v.status as string]))
      const finais = gravadas.map(n => ({ n, status: novoStatus.get(n.id) ?? (n.status as string) }))
      if (!finais.some(f => f.status === 'CONSERVADO')) continue
      for (const { n, status } of finais) {
        const decidivel = !['APROVADO', 'DESISTENTE'].includes(status) && unidadesFaltando(n, isTurmaSemestral(n.disciplina.turma.modalidade)).length === 0
        if (decidivel && status !== 'CONSERVADO') {
          throw new ErroValidacao(409, `${doAluno[0].notaOriginal.estudante.nome}: Conservado vale para todas as disciplinas — ${n.disciplina.nome} está como "${status}". Marque o aluno como Conservado em todas (ou em nenhuma).`)
        }
      }
    }

    // ── 2. Grava tudo numa transação: ou entra tudo, ou nada ──
    const now = new Date()
    const brTime = new Date(now.getTime() + (-3 * 60 + now.getTimezoneOffset()) * 60000) // mesmo horário do logAudit
    await prisma.$transaction(async tx => {
      for (const v of validadas) {
        await tx.notaFinalAudit.create({
          data: {
            notaFinalId: v.notaOriginal.id,
            notaAnterior: v.notaOriginal.nota,
            notaAtual: v.notaOriginal.nota, // nota original não muda
            status: v.status,
            modifiedById: userId
          }
        })
        await tx.notaFinal.update({
          where: { id: v.notaOriginal.id },
          data: { status: v.status, notaRecuperacao: v.rec, modifiedById: userId, modifiedAt: now }
        })
        await tx.auditLog.create({
          data: {
            userId,
            entityType: 'NOTA',
            entityId: v.notaOriginal.id,
            action: 'UPDATE',
            createdAt: brTime,
            details: JSON.stringify({
              alvo: v.notaOriginal.estudante.nome,
              disciplina: v.notaOriginal.disciplina.nome,
              anterior: { st: v.notaOriginal.status, rec: v.notaOriginal.notaRecuperacao },
              atual: { st: v.status, rec: v.rec },
              context: 'CONSELHO'
            })
          }
        })
      }
    })

    // devolve o que ficou gravado: a tela se atualiza por aqui, sem precisar recarregar a turma inteira
    const dois = (v: number) => String(v).padStart(2, '0')
    return NextResponse.json({
      message: 'Decisões do conselho salvas com sucesso', count: validadas.length,
      gravadas: validadas.map(v => ({ notaId: v.notaOriginal.id, estudanteId: v.notaOriginal.estudanteId, status: v.status, rec: v.rec })),
      marca: { em: `${dois(brTime.getUTCDate())}/${dois(brTime.getUTCMonth() + 1)} ${dois(brTime.getUTCHours())}:${dois(brTime.getUTCMinutes())}`, por: session.user.name?.trim() || null }
    })
  } catch (error: unknown) {
    if (error instanceof ErroValidacao) {
      return NextResponse.json({ message: error.message }, { status: error.status })
    }
    console.error('Erro ao salvar conselho:', error)
    return NextResponse.json({ message: 'Erro ao salvar decisões do conselho' }, { status: 500 })
  }
}
