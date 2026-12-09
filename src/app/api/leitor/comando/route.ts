// Leitor biométrico (ESP32): busca o próximo pedido da Direção (ex.: cadastrar digital).
// 204 = nada a fazer. O pedido entregue passa para EM_ANDAMENTO.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { DEDOS, expirarComandos, leitorDaRequisicao } from '@/lib/biometria'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Nome sem acento e curto, para caber na tela do leitor. */
const paraTela = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().slice(0, 40)

export async function GET(req: Request) {
  const leitor = await leitorDaRequisicao(req)
  if (!leitor) return NextResponse.json({ ok: false, erro: 'token inválido' }, { status: 401 })
  await expirarComandos(leitor.id)

  const proximo = await prisma.comandoLeitor.findFirst({
    where: { leitorId: leitor.id, status: 'PENDENTE' }, orderBy: { criadoEm: 'asc' },
  })
  if (!proximo) return new NextResponse(null, { status: 204 })

  // só um leitor pode pegar o pedido (evita corrida se o ESP32 repetir a chamada)
  const pegou = await prisma.comandoLeitor.updateMany({
    where: { id: proximo.id, status: 'PENDENTE' }, data: { status: 'EM_ANDAMENTO', mensagem: 'Leitor iniciou' },
  })
  if (!pegou.count) return new NextResponse(null, { status: 204 })

  return NextResponse.json({
    id: proximo.id,
    tipo: proximo.tipo,
    nome: paraTela(proximo.nomePessoa),
    dedo: proximo.dedo,
    dedoTexto: paraTela(DEDOS[proximo.dedo] ?? proximo.dedo),
  })
}
