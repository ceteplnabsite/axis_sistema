// Leitor biométrico (ESP32): teste de conexão. Responde o nome do leitor se o token for válido.
import { NextResponse } from 'next/server'
import { leitorDaRequisicao } from '@/lib/biometria'

export const runtime = 'nodejs'

export async function GET(req: Request) {
  const leitor = await leitorDaRequisicao(req)
  if (!leitor) return NextResponse.json({ ok: false, erro: 'token inválido' }, { status: 401 })
  return NextResponse.json({ ok: true, leitor: leitor.nome, hora: new Date().toISOString() })
}
