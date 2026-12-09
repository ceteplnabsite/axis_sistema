// Leitor biométrico (ESP32): devolve o resultado de um pedido.
//  POST { etapa: "texto" }                → só atualiza o andamento (aparece na tela da Direção)
//  POST { ok: true, template: "<base64>" } → cadastro concluído; o modelo é guardado criptografado
//  POST { ok: false, erro: "texto" }       → falhou (dedo não lido, digitais diferentes...)
//  POST { ok: false, duplicada: "<id>" }  → a digital nova é igual a uma já cadastrada (de outra pessoa): recusada
// O cadastro só é aceito depois que o leitor conferiu todas as digitais (rota /conferir).
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { DEDOS, TEMPLATE_MAX, TEMPLATE_MIN, criptografarTemplate, leitorDaRequisicao } from '@/lib/biometria'

export const runtime = 'nodejs'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const leitor = await leitorDaRequisicao(req)
  if (!leitor) return NextResponse.json({ ok: false, erro: 'token inválido' }, { status: 401 })
  const { id } = await params
  const cmd = await prisma.comandoLeitor.findUnique({ where: { id } })
  if (!cmd || cmd.leitorId !== leitor.id) return NextResponse.json({ ok: false, erro: 'pedido não encontrado' }, { status: 404 })
  if (cmd.status !== 'EM_ANDAMENTO') return NextResponse.json({ ok: false, erro: `pedido já está ${cmd.status}` }, { status: 409 })

  let body: { etapa?: unknown; ok?: unknown; erro?: unknown; template?: unknown; duplicada?: unknown; pontuacao?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ ok: false, erro: 'JSON inválido' }, { status: 400 }) }

  if (typeof body?.etapa === 'string') {
    await prisma.comandoLeitor.update({ where: { id }, data: { mensagem: body.etapa.slice(0, 120) } })
    return NextResponse.json({ ok: true })
  }

  if (body?.ok !== true && typeof body?.duplicada === 'string') {
    const igual = await prisma.digitalBiometrica.findUnique({
      where: { id: body.duplicada },
      select: { id: true, dedo: true, estudante: { select: { nome: true, matricula: true, turma: { select: { nome: true } } } }, user: { select: { name: true } } },
    })
    const quem = igual?.estudante ? `${igual.estudante.nome} (${igual.estudante.turma?.nome ?? 'sem turma'})`
      : igual?.user ? `${igual.user.name ?? 'usuário'} (servidor)` : 'outra pessoa'
    const dedo = igual ? (DEDOS[igual.dedo] ?? igual.dedo).toLowerCase() : ''
    const mensagem = `Essa digital já está cadastrada para ${quem}${dedo ? `, ${dedo}` : ''}. Não foi salva.`
    await prisma.comandoLeitor.update({ where: { id }, data: { status: 'ERRO', mensagem } })
    await logAudit(cmd.criadoPorId, 'BIOMETRIA', igual?.id ?? id, 'UPDATE', {
      acao: 'DIGITAL_REPETIDA_RECUSADA', pessoa: cmd.nomePessoa, estudanteId: cmd.estudanteId, userId: cmd.userId,
      dedo: cmd.dedo, igualA: quem, digitalExistente: igual?.id ?? null, pontuacao: typeof body.pontuacao === 'number' ? body.pontuacao : null, leitor: leitor.nome,
    })
    return NextResponse.json({ ok: true })
  }

  if (body?.ok !== true) {
    const erro = typeof body?.erro === 'string' ? body.erro.slice(0, 200) : 'Falha no leitor'
    await prisma.comandoLeitor.update({ where: { id }, data: { status: 'ERRO', mensagem: erro } })
    return NextResponse.json({ ok: true })
  }

  if (cmd.tipo !== 'CADASTRAR') return NextResponse.json({ ok: false, erro: 'tipo de pedido desconhecido' }, { status: 400 })
  if (!cmd.conferidoEm) {
    await prisma.comandoLeitor.update({ where: { id }, data: { status: 'ERRO', mensagem: 'O leitor não conferiu se a digital já existe (atualize o programa do leitor)' } })
    return NextResponse.json({ ok: false, erro: 'digital não conferida' }, { status: 409 })
  }
  const b64 = typeof body.template === 'string' ? body.template : ''
  const dados = /^[A-Za-z0-9+/]+={0,2}$/.test(b64) ? Buffer.from(b64, 'base64') : Buffer.alloc(0)
  if (dados.length < TEMPLATE_MIN || dados.length > TEMPLATE_MAX) {
    await prisma.comandoLeitor.update({ where: { id }, data: { status: 'ERRO', mensagem: `Modelo da digital inválido (${dados.length} bytes)` } })
    return NextResponse.json({ ok: false, erro: 'template inválido' }, { status: 400 })
  }

  const template = criptografarTemplate(dados)
  const dono = cmd.estudanteId ? { estudanteId: cmd.estudanteId } : { userId: cmd.userId! }
  const existente = await prisma.digitalBiometrica.findFirst({ where: { ...dono, dedo: cmd.dedo }, select: { id: true } })
  const digital = await prisma.$transaction(async tx => {
    const d = existente
      ? await tx.digitalBiometrica.update({ where: { id: existente.id }, data: { template, tamanho: dados.length, autorizacao: cmd.autorizacao, cadastradoEm: new Date(), cadastradoPorId: cmd.criadoPorId, leitorId: leitor.id } })
      : await tx.digitalBiometrica.create({ data: { ...dono, dedo: cmd.dedo, template, tamanho: dados.length, autorizacao: cmd.autorizacao, cadastradoPorId: cmd.criadoPorId, leitorId: leitor.id } })
    await tx.comandoLeitor.update({ where: { id }, data: { status: 'CONCLUIDO', mensagem: 'Digital cadastrada' } })
    return d
  })
  await logAudit(cmd.criadoPorId, 'BIOMETRIA', digital.id, existente ? 'UPDATE' : 'CREATE', {
    acao: 'CADASTRO_DIGITAL', pessoa: cmd.nomePessoa, estudanteId: cmd.estudanteId, userId: cmd.userId,
    dedo: cmd.dedo, autorizacao: cmd.autorizacao, leitor: leitor.nome,
  })
  return NextResponse.json({ ok: true })
}
