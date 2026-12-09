'use server'
// Biometria (só Direção e administrador): leitores e cadastro de digitais.
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { AUTORIZACOES, DEDOS, expirarComandos, hashToken, novoToken } from '@/lib/biometria'
import { ESTUDANTE_ATIVO } from '@/lib/notas-pendentes'

async function gestao() {
  const s = await auth()
  if (!s?.user || s.user.isPortalUser || !(s.user.isSuperuser || s.user.isDirecao)) throw new Error('Acesso restrito à Direção')
  return s.user
}

export async function listarLeitores() {
  await gestao()
  const ls = await prisma.leitorBiometrico.findMany({ orderBy: { criadoEm: 'asc' }, select: { id: true, nome: true, ativo: true, ultimoContato: true } })
  return ls.map(l => ({ ...l, ultimoContato: l.ultimoContato?.toISOString() ?? null }))
}

/** Cria o leitor e devolve o token UMA vez (só o hash fica no banco). */
export async function criarLeitor(nome: string) {
  const u = await gestao()
  const n = nome.trim().slice(0, 60)
  if (n.length < 2) return { erro: 'Dê um nome ao leitor (ex.: Leitor da Direção)' }
  const token = novoToken()
  const l = await prisma.leitorBiometrico.create({ data: { nome: n, tokenHash: hashToken(token), criadoPorId: u.id } })
  await logAudit(u.id, 'BIOMETRIA', l.id, 'CREATE', { acao: 'CRIAR_LEITOR', nome: n })
  return { id: l.id, token }
}

export async function novoTokenLeitor(id: string) {
  const u = await gestao()
  const token = novoToken()
  await prisma.leitorBiometrico.update({ where: { id }, data: { tokenHash: hashToken(token) } })
  await logAudit(u.id, 'BIOMETRIA', id, 'UPDATE', { acao: 'NOVO_TOKEN_LEITOR' })
  return { token }
}

export async function ativarLeitor(id: string, ativo: boolean) {
  const u = await gestao()
  await prisma.leitorBiometrico.update({ where: { id }, data: { ativo } })
  await logAudit(u.id, 'BIOMETRIA', id, 'UPDATE', { acao: ativo ? 'ATIVAR_LEITOR' : 'DESATIVAR_LEITOR' })
  return { ok: true }
}

export async function listarTurmas() {
  await gestao()
  return prisma.turma.findMany({
    where: { status: 'ATIVA', nome: { not: 'Transferidos / Evasão' } },
    select: { id: true, nome: true, turno: true }, orderBy: { nome: 'asc' },
  })
}

function idade(nasc: Date | null) {
  if (!nasc) return null
  const h = new Date()
  let a = h.getFullYear() - nasc.getFullYear()
  if (h.getMonth() < nasc.getMonth() || (h.getMonth() === nasc.getMonth() && h.getDate() < nasc.getDate())) a--
  return a
}

export async function estudantesDaTurma(turmaId: string) {
  await gestao()
  const es = await prisma.estudante.findMany({
    where: { turmaId, ...ESTUDANTE_ATIVO },
    select: { matricula: true, nome: true, dataNascimento: true, digitais: { select: { id: true, dedo: true, cadastradoEm: true }, orderBy: { cadastradoEm: 'asc' } } },
    orderBy: { nome: 'asc' },
  })
  return es.map(e => ({
    matricula: e.matricula, nome: e.nome, idade: idade(e.dataNascimento),
    digitais: e.digitais.map(d => ({ id: d.id, dedo: d.dedo, cadastradoEm: d.cadastradoEm.toISOString() })),
  }))
}

/** Pede ao leitor que cadastre a digital do estudante. Um pedido por vez em cada leitor. */
export async function pedirCadastro(p: { leitorId: string; estudanteId: string; dedo: string; autorizacao: string }) {
  const u = await gestao()
  if (!DEDOS[p.dedo]) return { erro: 'Escolha o dedo' }
  if (!AUTORIZACOES[p.autorizacao]) return { erro: 'Confirme o termo de autorização' }
  const leitor = await prisma.leitorBiometrico.findUnique({ where: { id: p.leitorId } })
  if (!leitor?.ativo) return { erro: 'Leitor não encontrado ou desativado' }
  const est = await prisma.estudante.findUnique({ where: { matricula: p.estudanteId }, select: { matricula: true, nome: true, status: true } })
  if (!est) return { erro: 'Estudante não encontrado' }
  await expirarComandos(leitor.id)
  const ocupado = await prisma.comandoLeitor.findFirst({ where: { leitorId: leitor.id, status: { in: ['PENDENTE', 'EM_ANDAMENTO'] } }, select: { nomePessoa: true } })
  if (ocupado) return { erro: `O leitor ainda está atendendo ${ocupado.nomePessoa}. Conclua ou cancele antes.` }
  const c = await prisma.comandoLeitor.create({ data: {
    leitorId: leitor.id, tipo: 'CADASTRAR', estudanteId: est.matricula, nomePessoa: est.nome,
    dedo: p.dedo, autorizacao: p.autorizacao, criadoPorId: u.id,
  } })
  return { id: c.id }
}

export async function statusPedido(id: string) {
  await gestao()
  await expirarComandos()
  const c = await prisma.comandoLeitor.findUnique({ where: { id }, select: { status: true, mensagem: true } })
  return c ?? { status: 'CANCELADO', mensagem: 'Pedido não encontrado' }
}

export async function cancelarPedido(id: string) {
  await gestao()
  await prisma.comandoLeitor.updateMany({ where: { id, status: { in: ['PENDENTE', 'EM_ANDAMENTO'] } }, data: { status: 'CANCELADO', mensagem: 'Cancelado pela Direção' } })
  return { ok: true }
}

export async function removerDigital(id: string) {
  const u = await gestao()
  const d = await prisma.digitalBiometrica.findUnique({ where: { id }, select: { id: true, dedo: true, estudanteId: true, userId: true, estudante: { select: { nome: true } } } })
  if (!d) return { erro: 'Digital não encontrada' }
  await prisma.digitalBiometrica.delete({ where: { id } })
  await logAudit(u.id, 'BIOMETRIA', id, 'DELETE', { acao: 'REMOVER_DIGITAL', pessoa: d.estudante?.nome, estudanteId: d.estudanteId, userId: d.userId, dedo: d.dedo })
  return { ok: true }
}
