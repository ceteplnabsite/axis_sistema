'use server'
// Página de Dependências: atualizar a lista com o Conselho e registrar o acompanhamento de cada DP. Só Direção/admin.
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { SITUACOES_DP, anoLetivoAtual, sincronizarComConselho, usuarioDaDirecao } from '@/lib/dependencias'

export async function atualizarComConselho(ano: number) {
  const u = await usuarioDaDirecao()
  if (!u) throw new Error('Só a Direção pode atualizar as dependências.')
  if (!Number.isInteger(ano) || ano < 2020 || ano > await anoLetivoAtual()) throw new Error('Ano inválido')
  const r = await sincronizarComConselho(ano, u.name ?? null)
  revalidatePath('/dashboard/dependencias')
  return r
}

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) || null : null)

export async function salvarAcompanhamento(id: string, dados: {
  situacao?: string; professor?: string | null; notaDependencia?: number | null; observacao?: string | null
}) {
  const u = await usuarioDaDirecao()
  if (!u) throw new Error('Só a Direção pode alterar as dependências.')
  const data: Record<string, unknown> = { atualizadoPorNome: u.name ?? null }
  if (dados.situacao !== undefined) {
    if (!(SITUACOES_DP as readonly string[]).includes(dados.situacao)) throw new Error('Situação inválida')
    data.situacao = dados.situacao
  }
  if ('professor' in dados) data.professor = texto(dados.professor, 120)
  if ('observacao' in dados) data.observacao = texto(dados.observacao, 1000)
  if ('notaDependencia' in dados) {
    const n = dados.notaDependencia
    if (n !== null && n !== undefined && !(Number.isFinite(n) && n >= 0 && n <= 10)) throw new Error('A nota vai de 0 a 10')
    data.notaDependencia = n == null ? null : Math.round(n * 10) / 10
  }
  const d = await prisma.dependencia.update({ where: { id }, data })
  return { ok: true, atualizadoEm: d.atualizadoEm.toISOString(), atualizadoPorNome: d.atualizadoPorNome }
}

/** Apaga uma DP que o Conselho desfez (só as marcadas "Conselho mudou") */
export async function descartarDependencia(id: string) {
  const u = await usuarioDaDirecao()
  if (!u) throw new Error('Só a Direção pode alterar as dependências.')
  const d = await prisma.dependencia.findUnique({ where: { id }, select: { conselhoMudou: true } })
  if (!d?.conselhoMudou) throw new Error('Só dá para descartar uma DP que o Conselho tirou.')
  await prisma.dependencia.delete({ where: { id } })
  revalidatePath('/dashboard/dependencias')
  return { ok: true }
}
