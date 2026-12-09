// Biometria: criptografia do modelo da digital e autenticação do leitor (ESP32).
// O modelo (template) é o "código" que o sensor gera a partir do dedo; nunca guardamos a imagem.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'crypto'
import { prisma } from '@/lib/prisma'

export const DEDOS: Record<string, string> = {
  POLEGAR_DIREITO: 'Polegar direito',
  INDICADOR_DIREITO: 'Indicador direito',
  MEDIO_DIREITO: 'Médio direito',
  POLEGAR_ESQUERDO: 'Polegar esquerdo',
  INDICADOR_ESQUERDO: 'Indicador esquerdo',
  MEDIO_ESQUERDO: 'Médio esquerdo',
}

export const AUTORIZACOES: Record<string, string> = {
  RESPONSAVEL: 'Termo assinado pelo responsável',
  PROPRIA: 'Termo assinado pela própria pessoa (maior de idade)',
}

/** Tamanho aceito do modelo vindo do sensor (AS608/R307/R503: 512 bytes; alguns modelos usam mais). */
export const TEMPLATE_MIN = 256
export const TEMPLATE_MAX = 4096

/** Comando que fica "em andamento" mais que isso é dado como perdido (leitor desligou no meio). */
export const COMANDO_TIMEOUT_MS = 3 * 60 * 1000
/** Leitor que falou com o Áxis há menos que isso aparece como online. */
export const LEITOR_ONLINE_MS = 30 * 1000

function chave(): Buffer {
  const k = process.env.BIOMETRIA_CHAVE
  if (!k) throw new Error('BIOMETRIA_CHAVE não configurada')
  const b = Buffer.from(k, 'base64')
  if (b.length !== 32) throw new Error('BIOMETRIA_CHAVE precisa ter 32 bytes em base64')
  return b
}

export function criptografarTemplate(dados: Buffer): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', chave(), iv)
  const enc = Buffer.concat([c.update(dados), c.final()])
  return [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.')
}

export function descriptografarTemplate(texto: string): Buffer {
  const [iv, tag, enc] = texto.split('.').map(p => Buffer.from(p, 'base64'))
  const d = createDecipheriv('aes-256-gcm', chave(), iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(enc), d.final()])
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** Token novo do leitor: mostrado uma única vez para gravar no ESP32. */
export const novoToken = () => 'axl_' + randomBytes(24).toString('base64url')

/** Identifica o leitor pelo cabeçalho Authorization: Bearer <token>. Atualiza o último contato. */
export async function leitorDaRequisicao(req: Request) {
  const m = /^Bearer\s+(axl_[A-Za-z0-9_-]{20,})$/.exec(req.headers.get('authorization') ?? '')
  if (!m) return null
  const h = hashToken(m[1])
  const leitor = await prisma.leitorBiometrico.findUnique({ where: { tokenHash: h } })
  if (!leitor || !leitor.ativo) return null
  // comparação em tempo constante (o findUnique já filtrou, isso é só defesa extra)
  if (!timingSafeEqual(Buffer.from(leitor.tokenHash), Buffer.from(h))) return null
  await prisma.leitorBiometrico.update({ where: { id: leitor.id }, data: { ultimoContato: new Date() } })
  return leitor
}

/** Marca como ERRO os comandos que ficaram presos em andamento. */
export async function expirarComandos(leitorId?: string) {
  await prisma.comandoLeitor.updateMany({
    where: { status: 'EM_ANDAMENTO', atualizadoEm: { lt: new Date(Date.now() - COMANDO_TIMEOUT_MS) }, ...(leitorId ? { leitorId } : {}) },
    data: { status: 'ERRO', mensagem: 'O leitor não respondeu a tempo' },
  })
  // pedido que nenhum leitor pegou em 10 minutos (leitor desligado) é cancelado
  await prisma.comandoLeitor.updateMany({
    where: { status: 'PENDENTE', criadoEm: { lt: new Date(Date.now() - 10 * 60 * 1000) }, ...(leitorId ? { leitorId } : {}) },
    data: { status: 'CANCELADO', mensagem: 'O leitor não buscou o pedido (estava desligado?)' },
  })
}
