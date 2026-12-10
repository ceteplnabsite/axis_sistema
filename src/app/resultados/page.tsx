import { prisma } from '@/lib/prisma'
import BoletimClient from './BoletimClient'
import { conselhoLiberado, inicioDoConselho, podeVerPrevia } from '@/lib/resultado-conselho'

export const metadata = { title: 'Consulte seu resultado · CETEP LNAB' }
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Página pública (sem login): o aluno consulta o próprio resultado pela matrícula.
 *  ?previa=1 (só Direção/admin logados): mostra o resultado do Conselho antes da data, mesmo com a consulta fechada. */
export default async function BoletimPage({ searchParams }: { searchParams: Promise<{ previa?: string }> }) {
  const config = await prisma.globalConfig.findUnique({ where: { id: 'global' }, select: { boletimOnlineAtivo: true, resultadoConselhoInicio: true } })
  const inicio = inicioDoConselho(config?.resultadoConselhoInicio)
  const previa = (await searchParams).previa === '1' && await podeVerPrevia()
  return (
    <BoletimClient
      aberto={!!config?.boletimOnlineAtivo || previa}
      previa={previa}
      conselhoInicio={inicio}
      conselhoLiberado={conselhoLiberado(inicio)}
    />
  )
}
