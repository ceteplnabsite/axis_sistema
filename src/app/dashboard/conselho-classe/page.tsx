import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import Link from "next/link"
import { ArrowLeft, Gavel, CheckCircle2, TrendingUp, Info, ListFilter, ShieldCheck } from "lucide-react"
import { getTurmasPermitidas } from "@/lib/data-fetching"
import { ESTUDANTE_ATIVO } from "@/lib/notas-pendentes"
import { isTurmaSemestral, unidadesFaltando } from "@/lib/conselho"

export const metadata = {
  title: 'Áxis - Conselho classe'
}

export const runtime = 'nodejs'

import ConselhoClasseList from "./ConselhoClasseList"

/** Decisões que encerram a disciplina no Conselho (o resto fica pendente) */
const RESOLVIDOS = ['APROVADO', 'APROVADO_CONSELHO', 'APROVADO_RECUPERACAO', 'DEPENDENCIA', 'CONSERVADO']

async function getTurmasComConselho(session: any) {
  const turmasPermitidas = await getTurmasPermitidas(session)

  // Só turmas ATIVAS (encerradas já passaram pelo Conselho; a de evasão não tem Conselho).
  // A contagem segue a mesma regra da tela da turma: alunos ativos × disciplinas da turma;
  // pendente = alguma disciplina sem nota ou com status fora de RESOLVIDOS.
  const turmas = await prisma.turma.findMany({
    where: { id: { in: turmasPermitidas.map(t => t.id) }, status: 'ATIVA', nome: { not: 'Transferidos / Evasão' } },
    select: {
      id: true, nome: true, curso: true, turno: true, modalidade: true,
      disciplinas: { select: { id: true } },
      estudantes: {
        where: ESTUDANTE_ATIVO,
        select: { notas: { select: {
          disciplinaId: true, status: true, disciplina: { select: { turmaId: true } },
          nota1: true, nota2: true, nota3: true, isDesistenteUnid1: true, isDesistenteUnid2: true, isDesistenteUnid3: true
        } } }
      }
    },
    orderBy: { nome: 'asc' }
  })

  // Mesma classificação da tela da turma, por disciplina:
  // APROVADO → resolvida; sem nota ou faltando unidade → aguardando nota;
  // decisão do Conselho → resolvida; senão → para decidir (média < 5 com tudo lançado).
  const alertas = await prisma.alertaNotaSigeduc.groupBy({
    by: ['disciplinaId'], where: { resolvidoEm: null, disciplina: { turmaId: { in: turmas.map(t => t.id) } } }, _count: true
  })
  const alertasPorDisc = new Map(alertas.map(a => [a.disciplinaId, a._count]))

  // Marcadores: última decisão do Conselho e última impressão da ata (data/hora e quem) por turma.
  // AuditLog guarda o horário já em Brasília.
  const ids = turmas.map(t => t.id)
  const decisoes = ids.length ? await prisma.$queryRaw<{ turma_id: string; em: Date; nome: string | null }[]>`
    SELECT DISTINCT ON (d.turma_id) d.turma_id, a.created_at AS em, u.name AS nome
    FROM audit_logs a
    JOIN notas_finais n ON n.id = a.entity_id
    JOIN disciplinas d ON d.id = n.disciplina_id
    LEFT JOIN users u ON u.id = a.user_id
    WHERE a.entity_type = 'NOTA' AND a.details LIKE '%"context":"CONSELHO"%' AND d.turma_id = ANY(${ids})
    ORDER BY d.turma_id, a.created_at DESC` : []
  const atas = ids.length ? await prisma.$queryRaw<{ turma_id: string; em: Date; nome: string | null }[]>`
    SELECT DISTINCT ON (a.entity_id) a.entity_id AS turma_id, a.created_at AS em, u.name AS nome
    FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
    WHERE a.entity_type = 'CONSELHO' AND a.details LIKE '%ATA_IMPRESSA%' AND a.entity_id = ANY(${ids})
    ORDER BY a.entity_id, a.created_at DESC` : []
  // created_at é gravado como "relógio de Brasília" em coluna sem fuso: formata pelos campos UTC
  const marca = (r?: { em: Date; nome: string | null }) => r ? {
    em: `${String(r.em.getUTCDate()).padStart(2, '0')}/${String(r.em.getUTCMonth() + 1).padStart(2, '0')} ${String(r.em.getUTCHours()).padStart(2, '0')}:${String(r.em.getUTCMinutes()).padStart(2, '0')}`,
    por: r.nome?.trim() || 'usuário removido'
  } : null
  const ultDecisao = new Map(decisoes.map(r => [r.turma_id, marca(r)]))
  const ultAta = new Map(atas.map(r => [r.turma_id, marca(r)]))

  const turmasProcessadas = turmas.filter(t => t.estudantes.length > 0 && t.disciplinas.length > 0).map(turma => {
    const semestral = isTurmaSemestral(turma.modalidade)
    let aguardando = 0, decidir = 0, pendentes = 0, itens = 0, itensAguardando = 0
    for (const est of turma.estudantes) {
      const porDisc = new Map(est.notas.filter(n => n.disciplina.turmaId === turma.id).map(n => [n.disciplinaId, n]))
      let ag = false, de = false
      for (const d of turma.disciplinas) {
        itens++
        const n = porDisc.get(d.id)
        if (n?.status === 'APROVADO') continue
        if (n?.status === 'CONSERVADO') continue // Conservado vale mesmo sem nota lançada
        if (!n || unidadesFaltando(n, semestral).length > 0) { ag = true; itensAguardando++ }
        else if (!RESOLVIDOS.includes(n.status)) de = true
      }
      if (ag) aguardando++
      if (de) decidir++
      if (ag || de) pendentes++
    }
    return {
      id: turma.id,
      nome: turma.nome,
      curso: turma.curso || 'Ensino Médio',
      turno: turma.turno || 'Não Definido',
      totalAlunosPendentes: pendentes,
      totalAlunosResolvidos: turma.estudantes.length - pendentes,
      alunosAguardandoNota: aguardando,
      alunosParaDecidir: decidir,
      alertasSigeduc: turma.disciplinas.reduce((s, d) => s + (alertasPorDisc.get(d.id) ?? 0), 0),
      /** % de disciplinas de aluno com todas as unidades lançadas (ou já aprovadas) */
      percentualLancado: itens ? Math.floor(((itens - itensAguardando) / itens) * 100) : 100,
      /** esperando = falta nota · pronta = tudo lançado, falta decidir · fechada = tudo decidido */
      situacao: (aguardando > 0 ? 'esperando' : decidir > 0 ? 'pronta' : 'fechada') as 'esperando' | 'pronta' | 'fechada',
      isResolvido: pendentes === 0,
      ultimaDecisao: ultDecisao.get(turma.id) ?? null,
      ataImpressa: ultAta.get(turma.id) ?? null
    }
  })

  return turmasProcessadas
}

export default async function ConselhoClassePage() {
  const session = await auth()
  
  if (!session) {
    redirect("/login")
  }

  const turmas = await getTurmasComConselho(session)
  const ehDirecao = !!(session.user.isSuperuser || session.user.isDirecao)

  const conselhoTips = [
    {
      title: "Conselho Ativo",
      description: "Delibere sobre o futuro acadêmico de alunos retidos na recuperação final.",
      icon: <ShieldCheck className="w-5 h-5 text-slate-700" />,
      color: "indigo"
    },
    {
      title: "Votos e Decisões",
      description: "As deliberações registradas aqui geram as atas automáticas de fechamento.",
      icon: <ListFilter className="w-5 h-5 text-slate-700" />,
      color: "blue"
    },
    {
      title: "Caminho Crítico",
      description: "Alunos com pendências na recuperação final requerem atenção imediata.",
      icon: <TrendingUp className="w-5 h-5 text-rose-600" />,
      color: "rose"
    }
  ]

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header Premium Estilo Resultados - Ajustado para ser Flush com o Layout */}
      <header className="bg-white/80 backdrop-blur-xl border-b border-slate-300 sticky top-0 z-50 -mx-4 -mt-4 md:-mx-8 md:-mt-8 mb-4 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto py-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-center space-x-5">
              <Link
                href="/dashboard"
                className="p-2 hover:bg-slate-200 rounded-lg transition-colors text-slate-400 hover:text-slate-700"
              >
                <ArrowLeft size={20} />
              </Link>
              <div>
                <h1 className="text-2xl font-medium text-slate-800 tracking-tight">Conselho de Classe</h1>
                <p className="text-base text-slate-700 font-medium">Gestão de deliberações e fechamento das turmas</p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-32 space-y-8">
        
        {/* Dicas Fixas - Estilo Resultados */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {conselhoTips.map((tip, index) => (
             <div key={index} className="bg-white/60 border border-slate-300/60 p-5 rounded-3xl flex items-start space-x-4 hover:bg-white hover:border-slate-300 hover:shadow-xl hover:shadow-slate-300/30 transition-all group">
                <div className={`p-3 rounded-2xl bg-${tip.color}-50 text-${tip.color}-600 group-hover:bg-${tip.color}-600 group-hover:text-white transition-all shadow-inner`}>
                   {tip.icon}
                </div>
                <div>
                  <h3 className="text-sm font-medium text-slate-800 uppercase tracking-widest mb-1">{tip.title}</h3>
                  <p className="text-[11px] font-medium text-slate-400 uppercase leading-relaxed">{tip.description}</p>
                </div>
             </div>
          ))}
        </div>

        {turmas.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-300 p-20 text-center">
              <div className="bg-emerald-50 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 border border-emerald-100">
                <CheckCircle2 className="w-8 h-8 text-emerald-500" />
              </div>
              <h2 className="text-lg font-medium text-slate-800 mb-1">Tudo em dia!</h2>
              <p className="text-slate-600 max-w-xs mx-auto text-sm">
                Não existem turmas aguardando deliberação de conselho.
              </p>
          </div>
        ) : (
          <ConselhoClasseList turmas={turmas} ehDirecao={ehDirecao} />
        )}
      </main>
    </div>
  )
}
