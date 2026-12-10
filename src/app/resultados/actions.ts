'use server'

import { cookies, headers } from 'next/headers'
import { prisma } from '@/lib/prisma'
import { boletimDoAluno, normalizarMatricula, type Boletim } from '@/lib/boletim'
import { conselhoLiberado, podeVerPrevia } from '@/lib/resultado-conselho'

const ENTIDADE = 'BOLETIM_ONLINE'
const JANELA_MIN = 15
const MAX_ERROS_APARELHO = 10 // quem erra muito é bloqueado só no próprio aparelho
const MAX_ERROS_REDE = 100    // Wi-Fi da escola e celular: muitos alunos saem com o mesmo IP
const COOKIE_ERROS = 'axis_resultado_erros' // "quantidade.inícioDaJanelaEmMs"
const BLOQUEADO = `Muitas tentativas. Tente de novo daqui a ${JANELA_MIN} minutos.`

/** Erros deste aparelho na janela atual (cookie ausente, vencido ou inválido = zero) */
function lerErrosAparelho(valor: string | undefined, agora: number) {
  const m = /^(\d{1,4})\.(\d{10,15})$/.exec(valor ?? '')
  const inicio = m ? Number(m[2]) : 0
  return m && inicio <= agora && agora - inicio < JANELA_MIN * 60_000 ? { qtd: Number(m[1]), inicio } : { qtd: 0, inicio: agora }
}

export type RespostaBoletim = { ok: true; boletim: Boletim } | { ok: false; erro: string }

/**
 * Consulta pública pela matrícula. A data de nascimento é pedida na tela mas NÃO é conferida
 * (decisão da Direção: a escola não tem a data de todos os alunos). Proteção que existe:
 * a consulta só funciona quando ligada em Configurações, e há limite de matrículas inexistentes a
 * cada JANELA_MIN minutos: por aparelho (cookie) e por rede (IP). O aparelho bloqueado não soma
 * erros na rede, para um aluno não travar os colegas. Toda consulta vai para a Auditoria.
 */
export async function consultarBoletim(matriculaDigitada: string, nascimento: string, previa = false): Promise<RespostaBoletim> {
  const config = await prisma.globalConfig.findUnique({ where: { id: 'global' }, select: { boletimOnlineAtivo: true, resultadoConselhoInicio: true } })
  const ehPrevia = previa && await podeVerPrevia()
  if (!config?.boletimOnlineAtivo && !ehPrevia) return { ok: false, erro: 'A consulta de resultados está fechada no momento.' }

  const matricula = normalizarMatricula(matriculaDigitada)
  if (matricula.length < 4) return { ok: false, erro: 'Digite a matrícula completa.' }
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(nascimento)) return { ok: false, erro: 'Informe a data de nascimento (dd/mm/aaaa).' }

  const agora = Date.now()
  const jarro = await cookies()
  const aparelho = lerErrosAparelho(jarro.get(COOKIE_ERROS)?.value, agora)
  if (aparelho.qtd >= MAX_ERROS_APARELHO) return { ok: false, erro: BLOQUEADO }

  const h = await headers()
  const ip = (h.get('x-forwarded-for')?.split(',')[0] || h.get('x-real-ip') || 'desconhecido').trim()
  const desde = new Date(agora - JANELA_MIN * 60_000)
  const erros = await prisma.auditLog.count({ where: { entityType: ENTIDADE, action: 'FALHA', ipAddress: ip, createdAt: { gte: desde } } })
  if (erros >= MAX_ERROS_REDE) return { ok: false, erro: BLOQUEADO }

  const boletim = await boletimDoAluno(matricula, { conselho: ehPrevia || conselhoLiberado(config?.resultadoConselhoInicio) })
  const sistema = await prisma.user.findFirst({ where: { isSuperuser: true, isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } })
  if (sistema) {
    await prisma.auditLog.create({ data: {
      userId: sistema.id, entityType: ENTIDADE, entityId: matricula, action: boletim ? 'CONSULTA' : 'FALHA', ipAddress: ip,
      details: JSON.stringify({ origem: ehPrevia ? 'prévia da Direção' : 'boletim online', encontrado: !!boletim })
    } })
  }
  if (!boletim) jarro.set(COOKIE_ERROS, `${aparelho.qtd + 1}.${aparelho.inicio}`, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/resultados', maxAge: JANELA_MIN * 60
  })
  if (!boletim) return { ok: false, erro: 'Matrícula não encontrada. Confira o número no seu comprovante de matrícula.' }
  if (!boletim.disciplinas.length) return { ok: false, erro: 'Ainda não há resultado para a sua turma. Procure a secretaria.' }
  return { ok: true, boletim }
}
