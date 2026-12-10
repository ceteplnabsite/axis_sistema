import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { dataValida } from '@/config/lembrete-notas'

export const runtime = 'nodejs'

export async function GET() {
  try {
  const config = await prisma.globalConfig.upsert({
    where: { id: 'global' },
    update: {},
    create: { id: 'global', isBancoQuestoesAtivo: true, anoLetivoAtual: new Date().getFullYear() }
  })
    // Buscar anos com dados cadastrados
    const turmas = await prisma.turma.groupBy({
      by: ['anoLetivo'],
      _count: { id: true },
      orderBy: { anoLetivo: 'desc' },
      where: { anoLetivo: { not: null } }
    })
    
    let availableYears = turmas.map((t: any) => t.anoLetivo).filter((y: any) => y !== null) as number[]
    
    // Garantir que o ano atual sempre apareça
    const currentYear = new Date().getFullYear()
    if (!availableYears.includes(currentYear)) {
      availableYears.push(currentYear)
    }
    
    // Garantir que o ano configurado apareça
    if (config.anoLetivoAtual && !availableYears.includes(config.anoLetivoAtual)) {
      availableYears.push(config.anoLetivoAtual)
    }
    
    availableYears.sort((a, b) => b - a)

    return NextResponse.json({ ...config, availableYears })
  } catch (error) {
    return NextResponse.json({ message: 'Erro ao buscar config' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await auth()
    if (!session || !session.user.isSuperuser) {
      return NextResponse.json({ message: 'Não autorizado' }, { status: 403 })
    }

    const body = await request.json()
    const { isBancoQuestoesAtivo, anoLetivoAtual, lembreteNotasAtivo, lembreteNotasInicio, resumoMensagensAtivo, boletimOnlineAtivo, resultadoConselhoInicio } = body
    
    // Filtra apenas campos definidos
    const data: any = {}
    if (isBancoQuestoesAtivo !== undefined) data.isBancoQuestoesAtivo = isBancoQuestoesAtivo
    if (anoLetivoAtual !== undefined) data.anoLetivoAtual = anoLetivoAtual
    if (lembreteNotasAtivo !== undefined) data.lembreteNotasAtivo = !!lembreteNotasAtivo
    if (resumoMensagensAtivo !== undefined) data.resumoMensagensAtivo = !!resumoMensagensAtivo
    if (boletimOnlineAtivo !== undefined) data.boletimOnlineAtivo = !!boletimOnlineAtivo
    if (resultadoConselhoInicio !== undefined) {
      if (!dataValida(resultadoConselhoInicio)) {
        return NextResponse.json({ message: 'Data do resultado do Conselho inválida' }, { status: 400 })
      }
      data.resultadoConselhoInicio = resultadoConselhoInicio
    }
    if (lembreteNotasInicio !== undefined) {
      if (!dataValida(lembreteNotasInicio)) {
        return NextResponse.json({ message: 'Data de início do lembrete inválida' }, { status: 400 })
      }
      data.lembreteNotasInicio = lembreteNotasInicio
    }

    const config = await prisma.globalConfig.upsert({
      where: { id: 'global' },
      update: data,
      create: { 
        id: 'global', 
        isBancoQuestoesAtivo: isBancoQuestoesAtivo ?? true,
        anoLetivoAtual: anoLetivoAtual ?? new Date().getFullYear(),
        ...(data.lembreteNotasAtivo !== undefined ? { lembreteNotasAtivo: data.lembreteNotasAtivo } : {}),
        ...(data.lembreteNotasInicio ? { lembreteNotasInicio: data.lembreteNotasInicio } : {}),
        ...(data.resumoMensagensAtivo !== undefined ? { resumoMensagensAtivo: data.resumoMensagensAtivo } : {}),
        ...(data.boletimOnlineAtivo !== undefined ? { boletimOnlineAtivo: data.boletimOnlineAtivo } : {}),
        ...(data.resultadoConselhoInicio ? { resultadoConselhoInicio: data.resultadoConselhoInicio } : {})
      }
    })
    
    // Invalidar caches
    revalidatePath('/dashboard', 'layout')
    revalidatePath('/portal', 'layout')
    revalidatePath('/resultados')

    return NextResponse.json(config)
  } catch (error) {
    return NextResponse.json({ message: 'Erro ao atualizar config' }, { status: 500 })
  }
}
