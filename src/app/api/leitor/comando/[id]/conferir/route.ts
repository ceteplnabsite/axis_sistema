// Leitor biométrico (ESP32): entrega, em páginas, as digitais já cadastradas para o leitor comparar com a nova
// (o formato do modelo é do próprio sensor, então quem compara é o sensor, não o servidor).
//  GET ?pagina=0 → { total, fim, itens: [{ id, t: "<base64>" }] }
// Ficam de fora as digitais da própria pessoa (refazer o cadastro não pode acusar ela mesma).
// Quando a última página é entregue, o pedido fica marcado como conferido; sem isso o cadastro é recusado.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { descriptografarTemplate, leitorDaRequisicao } from '@/lib/biometria'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const POR_PAGINA = 8   // ~16 KB de JSON por página: cabe com folga na memória do ESP32

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const leitor = await leitorDaRequisicao(req)
  if (!leitor) return NextResponse.json({ ok: false, erro: 'token inválido' }, { status: 401 })
  const { id } = await params
  const cmd = await prisma.comandoLeitor.findUnique({ where: { id } })
  if (!cmd || cmd.leitorId !== leitor.id) return NextResponse.json({ ok: false, erro: 'pedido não encontrado' }, { status: 404 })
  if (cmd.status !== 'EM_ANDAMENTO') return NextResponse.json({ ok: false, erro: `pedido já está ${cmd.status}` }, { status: 409 })

  const pagina = Math.max(0, parseInt(new URL(req.url).searchParams.get('pagina') ?? '0', 10) || 0)
  const where = cmd.estudanteId
    ? { OR: [{ estudanteId: null }, { estudanteId: { not: cmd.estudanteId } }] }
    : { OR: [{ userId: null }, { userId: { not: cmd.userId! } }] }
  const [total, ds] = await Promise.all([
    prisma.digitalBiometrica.count({ where }),
    prisma.digitalBiometrica.findMany({
      where, select: { id: true, template: true },
      orderBy: [{ cadastradoEm: 'desc' }, { id: 'asc' }],   // as mais recentes primeiro: é onde costuma estar a confusão
      skip: pagina * POR_PAGINA, take: POR_PAGINA,
    }),
  ])
  const fim = (pagina + 1) * POR_PAGINA >= total
  // o aviso de andamento também renova o prazo do pedido (atualizadoEm)
  await prisma.comandoLeitor.update({
    where: { id },
    data: { mensagem: `Conferindo se a digital já existe (${Math.min((pagina + 1) * POR_PAGINA, total)} de ${total})`, ...(fim ? { conferidoEm: new Date() } : {}) },
  })
  return NextResponse.json({
    total, fim,
    itens: ds.map(d => ({ id: d.id, t: descriptografarTemplate(d.template).toString('base64') })),
  })
}
