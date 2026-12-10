import { redirect } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, ClipboardList } from 'lucide-react'
import { prisma } from '@/lib/prisma'
import { ORIENTACAO_POR_CATEGORIA } from '@/lib/boletim'
import { anoLetivoAtual, diferencasComConselho, usuarioDaDirecao } from '@/lib/dependencias'
import DependenciasClient, { type LinhaDp } from './DependenciasClient'

export const metadata = { title: 'Áxis - Dependências' }
export const runtime = 'nodejs'

export default async function DependenciasPage({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  const u = await usuarioDaDirecao()
  if (!u) redirect('/dashboard')

  const atual = await anoLetivoAtual()
  const anosNaTabela = (await prisma.dependencia.findMany({ distinct: ['anoOrigem'], select: { anoOrigem: true } })).map(a => a.anoOrigem)
  const anos = [...new Set([...anosNaTabela, atual])].sort((a, b) => b - a)
  const pedido = Number((await searchParams).ano)
  // padrão: o ano letivo atual se já tiver DP nele; senão, o mais recente com DP (ex.: em 2027, as DPs de 2026)
  const ano = anos.includes(pedido) ? pedido : (anosNaTabela.includes(atual) || !anosNaTabela.length ? atual : Math.max(...anosNaTabela))

  const [linhas, dif] = await Promise.all([
    prisma.dependencia.findMany({ where: { anoOrigem: ano }, orderBy: [{ turmaOrigem: 'asc' }, { nomeEstudante: 'asc' }, { disciplina: 'asc' }] }),
    diferencasComConselho(ano),
  ])

  const dados: LinhaDp[] = linhas.map(l => ({
    id: l.id, matricula: l.matricula, nome: l.nomeEstudante, turma: l.turmaOrigem, serie: l.serie, modalidade: l.modalidade,
    turno: l.turno, curso: l.curso, disciplina: l.disciplina, media: l.media, notaRecuperacao: l.notaRecuperacao,
    categoria: l.categoria as LinhaDp['categoria'], situacao: l.situacao as LinhaDp['situacao'], professor: l.professor,
    notaDependencia: l.notaDependencia, observacao: l.observacao, conselhoMudou: l.conselhoMudou,
    semOrigem: !l.notaFinalId, atualizadoEm: l.atualizadoEm.toISOString(), atualizadoPorNome: l.atualizadoPorNome,
  }))

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        <div className="flex items-center gap-3">
          <Link href="/dashboard" className="p-2 rounded-lg hover:bg-white border border-transparent hover:border-slate-200 text-slate-500">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="p-2 rounded-xl bg-rose-100 text-rose-700"><ClipboardList className="w-6 h-6" /></div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Dependências</h1>
            <p className="text-sm text-slate-500">Quem ficou em DP no Conselho e o acompanhamento no ano seguinte</p>
          </div>
        </div>
        <DependenciasClient
          ano={ano}
          anos={anos}
          linhas={dados}
          orientacoes={ORIENTACAO_POR_CATEGORIA}
          pendentes={{ novas: dif.novas.length, remover: dif.remover.length, marcar: dif.marcar.length, voltaram: dif.voltaram.length }}
        />
      </div>
    </div>
  )
}
