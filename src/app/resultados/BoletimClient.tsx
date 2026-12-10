"use client"

import { useState } from "react"
import { AlertTriangle, BookOpen, CalendarDays, CheckCircle2, CircleDashed, Eye, Gavel, Lock, LogOut, Printer, Search } from "lucide-react"
import { consultarBoletim } from "./actions"
import type { Boletim, CodigoFinal, DisciplinaBoletim } from "@/lib/boletim"

const fmt = (v: number) => v.toFixed(1).replace('.', ',')
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

const COLUNAS: Record<number, string> = { 3: 'grid-cols-3', 4: 'grid-cols-4', 5: 'grid-cols-5' }

/** Cores do resultado final (depois da recuperação e do Conselho) */
const COR_FINAL: Record<CodigoFinal, string> = {
  AP: 'bg-emerald-500 text-white', AR: 'bg-emerald-600 text-white', AC: 'bg-teal-600 text-white',
  DP: 'bg-rose-600 text-white', CO: 'bg-slate-800 text-white', RC: 'bg-amber-100 text-amber-900 border border-amber-300',
  DE: 'bg-slate-200 text-slate-700',
}
/** Máscara dd/mm/aaaa enquanto digita */
const mascaraData = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 8)
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/')
}

type Props = { aberto: boolean; previa: boolean; conselhoInicio: string; conselhoLiberado: boolean }

export default function BoletimClient({ aberto, previa, conselhoInicio, conselhoLiberado }: Props) {
  const [matricula, setMatricula] = useState('')
  const [nascimento, setNascimento] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [boletim, setBoletim] = useState<Boletim | null>(null)

  const consultar = async (e: React.FormEvent) => {
    e.preventDefault()
    setErro(null)
    setCarregando(true)
    try {
      const r = await consultarBoletim(matricula, nascimento, previa)
      if (r.ok) setBoletim(r.boletim)
      else setErro(r.erro)
    } catch {
      setErro('Não foi possível consultar agora. Tente de novo em instantes.')
    } finally {
      setCarregando(false)
    }
  }

  const sair = () => { setBoletim(null); setMatricula(''); setNascimento(''); setErro(null) }

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <div className="max-w-xl mx-auto px-4 py-8 sm:py-12">
        <header className={`text-center ${boletim ? 'mb-5 print:mb-3' : 'mb-8'}`}>
          <img src="/images/logo_axis_azul.png" alt="Áxis" className={`mx-auto object-contain ${boletim ? 'h-12' : 'h-20 sm:h-24'}`} />
          <p className="mt-3 text-slate-600 font-semibold text-sm uppercase tracking-wide">Consulte seu resultado</p>
          <p className="text-slate-500 font-medium text-xs mt-0.5">CETEP/LNAB</p>
        </header>

        {previa && (
          <div className="mb-4 flex items-start gap-2 rounded-2xl border border-violet-300 bg-violet-50 px-4 py-3 text-sm text-violet-900 print:hidden">
            <Eye size={18} className="shrink-0 mt-0.5" />
            <p><b>Prévia da Direção.</b> Você está vendo o resultado depois do Conselho como o aluno verá
              {conselhoLiberado ? ' (já liberado para os alunos).' : ` a partir de ${diaMes(conselhoInicio)}. Os alunos ainda não veem.`}</p>
          </div>
        )}
        {!aberto ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
            <Lock className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="font-medium text-slate-800">A consulta de resultados está fechada no momento.</p>
            <p className="text-sm text-slate-500">Ela é aberta pela Direção depois do fechamento das notas.</p>
          </div>
        ) : !boletim ? (
          <form onSubmit={consultar} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Matrícula</span>
              <input value={matricula} onChange={e => setMatricula(e.target.value)} inputMode="numeric" autoComplete="off" required
                placeholder="Ex.: 9666533"
                className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3 text-lg tracking-wider text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Data de nascimento</span>
              <input value={nascimento} onChange={e => setNascimento(mascaraData(e.target.value))} required
                inputMode="numeric" autoComplete="off" placeholder="dd/mm/aaaa" pattern="\d{2}/\d{2}/\d{4}" title="Use o formato dd/mm/aaaa"
                className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3 text-lg tracking-wider text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </label>
            {erro && <p role="alert" className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{erro}</p>}
            <button type="submit" disabled={carregando}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-slate-900 text-white py-3.5 font-semibold hover:bg-slate-800 disabled:opacity-60">
              <Search size={18} /> {carregando ? 'Consultando…' : 'Ver meu resultado'}
            </button>
            <p className="text-xs text-slate-500 text-center">Seus dados não ficam salvos neste aparelho.</p>
            {!conselhoLiberado && !previa && (
              <p className="text-xs text-indigo-800 bg-indigo-50 border border-indigo-100 rounded-xl px-3 py-2 text-center">
                O resultado final, com a nota da recuperação e a decisão do Conselho de Classe, sai em <b>{diaMes(conselhoInicio)}</b>.
              </p>
            )}
          </form>
        ) : (
          <Resultado boletim={boletim} onSair={sair} />
        )}
      </div>
    </div>
  )
}

function Resultado({ boletim: b, onSair }: { boletim: Boletim; onSair: () => void }) {
  if (b.conselho) return <ResultadoFinal boletim={b} onSair={onSair} />
  const ap = b.disciplinas.filter(d => d.situacao === 'AP').length
  const rc = b.disciplinas.filter(d => d.situacao === 'RC' && !d.faltando.length).length
  const rcProvisorio = b.disciplinas.filter(d => (d.situacao === 'RC' || d.situacao === 'DP') && d.faltando.length).length
  const dp = b.disciplinas.filter(d => d.situacao === 'DP' && !d.faltando.length).length
  const semNota = b.disciplinas.filter(d => !d.unidades).length
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <p className="text-lg font-semibold text-slate-900 uppercase leading-snug">{b.nome}</p>
        <p className="text-sm text-slate-600 mt-1">
          <b>{b.turma}</b>{b.curso ? ` · ${b.curso}` : ''}{b.turno ? ` · ${b.turno}` : ''} · {b.periodo}
          {b.encerrada && <span className="ml-2 text-amber-700">(turma encerrada)</span>}
        </p>
        <div className="flex flex-wrap gap-2 mt-4 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-800 px-3 py-1"><CheckCircle2 size={14} /> {ap} aprovada{ap === 1 ? '' : 's'}</span>
          {rc > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-500 text-white px-3 py-1"><AlertTriangle size={14} /> {rc} em recuperação</span>}
          {dp > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 text-white px-3 py-1"><AlertTriangle size={14} /> {dp} em dependência</span>}
          {rcProvisorio > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 text-orange-800 px-3 py-1"><AlertTriangle size={14} /> {rcProvisorio} abaixo de 5, faltam notas</span>}
          {semNota > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 text-slate-600 px-3 py-1"><CircleDashed size={14} /> {semNota} sem nota</span>}
        </div>
      </div>

      <MinhasProvas disciplinas={b.disciplinas} />

      <ul className="space-y-2">
        {b.disciplinas.map(d => <LinhaDisciplina key={d.nome} d={d} />)}
      </ul>

      <div className="text-xs text-slate-500 bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
        <p><b className="text-emerald-700">AP</b>: média 5 ou mais. <b className="text-orange-700">RC</b>: média abaixo de 5. Procure a coordenação sobre a recuperação.</p>
        <p>A média conta 0 para a unidade ainda sem nota. Quando o professor lançar, o resultado pode mudar.</p>
        <p>Resultado provisório; o resultado oficial é o da secretaria.</p>
      </div>

      <div className="flex gap-2 print:hidden">
        <button onClick={() => window.print()} className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-3 font-medium text-slate-700 hover:bg-slate-50">
          <Printer size={18} /> Imprimir / salvar PDF
        </button>
        <button onClick={onSair} className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-slate-900 text-white py-3 font-medium hover:bg-slate-800">
          <LogOut size={18} /> Sair
        </button>
      </div>
    </div>
  )
}

/** Provas de recuperação do aluno em ordem de data (horário oficial). Provisório = ainda falta nota de unidade. */
function MinhasProvas({ disciplinas }: { disciplinas: DisciplinaBoletim[] }) {
  const rc = disciplinas.filter(d => d.situacao === 'RC')
  if (!rc.length) return null
  const comData = rc.filter(d => d.recuperacao?.data).sort((a, b) => (a.recuperacao!.data! + a.nome).localeCompare(b.recuperacao!.data! + b.nome))
  const semData = rc.filter(d => !d.recuperacao?.data)
  return (
    <section className="bg-white rounded-2xl border border-indigo-200 shadow-sm overflow-hidden break-inside-avoid">
      <h2 className="flex items-center gap-2 px-4 py-3 bg-indigo-50 text-sm font-semibold text-indigo-900">
        <CalendarDays size={16} /> Minhas provas de recuperação
      </h2>
      <ul className="divide-y divide-slate-100">
        {comData.map(d => (
          <li key={d.nome} className="flex items-start justify-between gap-3 px-4 py-2.5">
            <span className="text-sm text-slate-800">
              {d.nome}
              {d.faltando.length > 0 && <span className="block text-xs text-orange-700">caso você fique em recuperação (ainda falta nota)</span>}
            </span>
            <span className="shrink-0 text-sm font-semibold text-slate-900 tabular-nums">{d.recuperacao!.quando}</span>
          </li>
        ))}
        {semData.map(d => (
          <li key={d.nome} className="flex items-start justify-between gap-3 px-4 py-2.5">
            <span className="text-sm text-slate-800">
              {d.nome}
              {d.faltando.length > 0 && <span className="block text-xs text-orange-700">caso você fique em recuperação (ainda falta nota)</span>}
            </span>
            <span className="shrink-0 text-xs text-slate-500">data a confirmar com a coordenação</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function LinhaDisciplina({ d }: { d: DisciplinaBoletim }) {
  const provisorio = (d.situacao === 'RC' || d.situacao === 'DP') && d.faltando.length > 0
  const corMedia = d.situacao === 'AP' ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
    : provisorio ? 'bg-orange-50 border-orange-200 text-orange-800'
    : d.situacao === 'DP' ? 'bg-rose-600 border-rose-600 text-white' : 'bg-orange-500 border-orange-500 text-white'
  return (
    <li className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden break-inside-avoid">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
        <p className="font-semibold text-slate-900 leading-snug">{d.nome}</p>
        {d.situacao ? (
          <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold ${
            d.situacao === 'AP' ? 'bg-emerald-500 text-white'
              : provisorio ? 'bg-orange-100 text-orange-800 border border-orange-200'
              : d.situacao === 'DP' ? 'bg-rose-600 text-white' : 'bg-orange-500 text-white'}`}>
            {d.situacao}
          </span>
        ) : (
          <span className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-medium border border-dashed border-slate-300 bg-slate-50 text-slate-500">sem nota</span>
        )}
      </div>

      {d.unidades ? (
        <div className="p-3">
          <div className={`grid gap-2 ${d.unidades.length === 3 ? 'grid-cols-4' : 'grid-cols-3'}`}>
            {d.unidades.map(u => (
              <div key={u.u} className={`rounded-xl border text-center py-2 ${u.nota === null ? 'border-dashed border-slate-300 bg-slate-50' : 'border-slate-200 bg-white'}`}>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{u.u}ª unid.</p>
                <p className={`mt-0.5 text-lg font-semibold tabular-nums ${u.nota === null ? 'text-slate-300' : u.nota >= 5 ? 'text-slate-900' : 'text-orange-600'}`}>
                  {u.nota !== null ? fmt(u.nota) : '—'}
                </p>
                {u.infrequente && <p className="text-[9px] font-bold text-orange-600 -mt-0.5">INFREQUENTE</p>}
              </div>
            ))}
            <div className={`rounded-xl border text-center py-2 ${corMedia}`}>
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-80">Média</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums">{fmt(d.media ?? 0)}</p>
            </div>
          </div>
          {d.faltando.length > 0 && (
            <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-orange-50 px-2.5 py-1.5 text-xs text-orange-800">
              <AlertTriangle size={13} className="shrink-0" />
              Falta a nota da{d.faltando.length > 1 ? 's' : ''} {d.faltando.map(u => `${u}ª`).join(' e ')} unidade{d.faltando.length > 1 ? 's' : ''}. A média conta 0 por enquanto.
            </p>
          )}
        </div>
      ) : (
        <p className="px-4 py-3 text-sm text-slate-500">O professor ainda não lançou nota nesta disciplina.</p>
      )}

      {d.situacao === 'DP' && (
        <p className="mx-3 mb-3 flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
          <AlertTriangle size={13} className="shrink-0 mt-0.5" />
          {provisorio
            ? 'Esta disciplina não tem recuperação: se a média final ficar abaixo de 5, ela fica em Dependência.'
            : 'Esta disciplina não tem recuperação: com média abaixo de 5, ela fica em Dependência.'}
        </p>
      )}
      {d.situacao === 'RC' && (
        <div className="mx-3 mb-3 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-700">
            <BookOpen size={13} /> Recuperação{provisorio ? ' (caso você fique em recuperação)' : ''}
          </p>
          {d.recuperacao ? (
            <>
              {d.recuperacao.assunto
                ? <p className="mt-1 text-sm text-slate-800 whitespace-pre-line">{d.recuperacao.assunto}</p>
                : <p className="mt-1 text-sm text-slate-500">O professor ainda não informou o assunto da recuperação.</p>}
              {(d.recuperacao.quando || d.recuperacao.orientacoes) && (
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                  {d.recuperacao.quando && <span className="inline-flex items-center gap-1"><CalendarDays size={12} /> {d.recuperacao.quando}</span>}
                  {d.recuperacao.quando && d.recuperacao.orientacoes && <span aria-hidden>·</span>}
                  {d.recuperacao.orientacoes && <span>{d.recuperacao.orientacoes}</span>}
                </p>
              )}
            </>
          ) : (
            <p className="mt-1 text-sm text-slate-500">O professor ainda não informou o assunto da recuperação.</p>
          )}
        </div>
      )}
    </li>
  )
}

/** Depois da data de liberação: resultado de cada disciplina após a recuperação e o Conselho de Classe */
function ResultadoFinal({ boletim: b, onSair }: { boletim: Boletim; onSair: () => void }) {
  const conta = (c: CodigoFinal[]) => b.disciplinas.filter(d => d.final && c.includes(d.final.codigo)).length
  const aprovadas = conta(['AP', 'AR', 'AC'])
  const dp = conta(['DP']), co = conta(['CO']), rc = conta(['RC'])
  const semNota = b.disciplinas.filter(d => !d.unidades).length
  // em cima: as que foram para a recuperação (com a nota e a decisão); embaixo: as já aprovadas pela média
  const foramRecuperacao = b.disciplinas.filter(d => d.final && d.final.codigo !== 'AP')
  const aprovadasPelaMedia = b.disciplinas.filter(d => d.final?.codigo === 'AP')
  const semNotaLista = b.disciplinas.filter(d => !d.final)
  // recomendações de quem ficou em Dependência, agrupadas pelo texto (TCC do 3º ano tem orientação própria)
  const emDp = b.disciplinas.filter(d => d.final?.codigo === 'DP' && d.final.orientacao)
  const grupos = [...emDp.reduce((m, d) => m.set(d.final!.orientacao!, [...(m.get(d.final!.orientacao!) ?? []), d.nome]), new Map<string, string[]>())]
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-700"><Gavel size={14} /> Resultado final · após o Conselho de Classe</p>
        <p className="mt-2 text-lg font-semibold text-slate-900 uppercase leading-snug">{b.nome}</p>
        <p className="text-sm text-slate-600 mt-1">
          <b>{b.turma}</b>{b.curso ? ` · ${b.curso}` : ''}{b.turno ? ` · ${b.turno}` : ''} · {b.periodo}
        </p>
        <div className="flex flex-wrap gap-2 mt-4 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-800 px-3 py-1"><CheckCircle2 size={14} /> {aprovadas} aprovada{aprovadas === 1 ? '' : 's'}</span>
          {dp > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 text-white px-3 py-1"><AlertTriangle size={14} /> {dp} em dependência</span>}
          {co > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 text-white px-3 py-1"><AlertTriangle size={14} /> {co} conservada{co === 1 ? '' : 's'}</span>}
          {rc > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 text-amber-900 px-3 py-1"><CircleDashed size={14} /> {rc} aguardando o Conselho</span>}
          {semNota > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 text-slate-600 px-3 py-1"><CircleDashed size={14} /> {semNota} sem nota</span>}
        </div>
      </div>

      {emDp.length > 0 && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4 break-inside-avoid">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-rose-900"><AlertTriangle size={15} /> Recomendações: dependência</h2>
          <ul className="mt-2 space-y-2 text-sm text-rose-900">
            {grupos.map(([texto, nomes]) => (
              <li key={texto}><b>{nomes.join(', ')}:</b> {texto}</li>
            ))}
          </ul>
        </section>
      )}
      {foramRecuperacao.length > 0 && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-1.5 px-1 text-sm font-semibold text-indigo-900"><Gavel size={15} /> Recuperação e decisão do Conselho</h2>
          <ul className="space-y-2">{foramRecuperacao.map(d => <LinhaFinal key={d.nome} d={d} />)}</ul>
        </section>
      )}
      {aprovadasPelaMedia.length > 0 && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-1.5 px-1 text-sm font-semibold text-emerald-800"><CheckCircle2 size={15} /> Aprovadas pela média das unidades</h2>
          <ul className="space-y-2">{aprovadasPelaMedia.map(d => <LinhaFinal key={d.nome} d={d} />)}</ul>
        </section>
      )}
      {semNotaLista.length > 0 && (
        <ul className="space-y-2">{semNotaLista.map(d => <LinhaFinal key={d.nome} d={d} />)}</ul>
      )}

      <div className="text-xs text-slate-500 bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
        <p><b className="text-emerald-700">AP</b> aprovado pela média das unidades · <b className="text-emerald-700">AR</b> aprovado na recuperação (nota 5 ou mais) ·{' '}
          <b className="text-teal-700">AC</b> aprovado pelo Conselho de Classe · <b className="text-rose-700">DP</b> dependência (cursa a disciplina de novo) ·{' '}
          <b className="text-slate-800">CO</b> conservado · <b className="text-amber-700">RC</b> ainda sem decisão do Conselho.</p>
        <p>NR: não realizou a prova de recuperação. Dúvidas sobre o resultado: procure a coordenação.</p>
        <p>O resultado oficial é o da secretaria.</p>
      </div>

      <div className="flex gap-2 print:hidden">
        <button onClick={() => window.print()} className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-3 font-medium text-slate-700 hover:bg-slate-50">
          <Printer size={18} /> Imprimir / salvar PDF
        </button>
        <button onClick={onSair} className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-slate-900 text-white py-3 font-medium hover:bg-slate-800">
          <LogOut size={18} /> Sair
        </button>
      </div>
    </div>
  )
}

function LinhaFinal({ d }: { d: DisciplinaBoletim }) {
  const f = d.final
  const passouPelaRecuperacao = !!f && f.codigo !== 'AP' && d.situacao !== 'DP'
  return (
    <li className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden break-inside-avoid">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
        <p className="font-semibold text-slate-900 leading-snug">{d.nome}</p>
        {f ? (
          <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold ${COR_FINAL[f.codigo]}`} title={f.rotulo}>{f.codigo}</span>
        ) : (
          <span className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-medium border border-dashed border-slate-300 bg-slate-50 text-slate-500">sem nota</span>
        )}
      </div>

      {d.unidades && f ? (
        <div className="p-3 space-y-2">
          <div className={`grid gap-2 ${COLUNAS[d.unidades.length + 1 + (passouPelaRecuperacao ? 1 : 0)] ?? 'grid-cols-4'}`}>
            {d.unidades.map(u => (
              <div key={u.u} className={`rounded-xl border text-center py-2 ${u.nota === null ? 'border-dashed border-slate-300 bg-slate-50' : 'border-slate-200 bg-white'}`}>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{u.u}ª unid.</p>
                <p className={`mt-0.5 text-lg font-semibold tabular-nums ${u.nota === null ? 'text-slate-300' : u.nota >= 5 ? 'text-slate-900' : 'text-orange-600'}`}>
                  {u.nota !== null ? fmt(u.nota) : '—'}
                </p>
              </div>
            ))}
            <div className="rounded-xl border border-slate-200 bg-slate-50 text-center py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Média</p>
              <p className={`mt-0.5 text-lg font-bold tabular-nums ${(d.media ?? 0) >= 5 ? 'text-slate-900' : 'text-orange-600'}`}>{fmt(d.media ?? 0)}</p>
            </div>
            {passouPelaRecuperacao && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 text-center py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-700">Recup.</p>
                <p className={`mt-0.5 text-lg font-bold tabular-nums ${f.rec !== null && f.rec >= 5 ? 'text-indigo-900' : 'text-orange-600'}`}>
                  {f.naoRealizou ? 'NR' : f.rec !== null ? fmt(f.rec) : '—'}
                </p>
              </div>
            )}
          </div>
          <div className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${
            f.codigo === 'DP' || f.codigo === 'CO' ? 'bg-rose-50 border border-rose-200 text-rose-900'
              : f.codigo === 'RC' ? 'bg-amber-50 border border-amber-200 text-amber-900'
              : 'bg-emerald-50 border border-emerald-200 text-emerald-900'}`}>
            {f.peloConselho ? <Gavel size={15} className="shrink-0 mt-0.5" /> : <CheckCircle2 size={15} className="shrink-0 mt-0.5" />}
            <p>
              <b>{f.peloConselho ? 'Decisão do Conselho: ' : 'Resultado: '}{f.rotulo}</b>
              {f.codigo === 'AR' && f.rec !== null && <span> com nota {fmt(f.rec)} na recuperação.</span>}
              {f.codigo === 'DP' && d.situacao === 'DP' && <span>. Esta disciplina não tem recuperação.</span>}
              {f.codigo === 'RC' && <span>. A decisão ainda não foi registrada; procure a coordenação.</span>}
              {f.peloConselho && f.naoRealizou && f.codigo !== 'DE' && <span> (não realizou a recuperação)</span>}
            </p>
          </div>
          {f.orientacao && (
            <p className="flex items-start gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm text-rose-900">
              <CalendarDays size={15} className="shrink-0 mt-0.5" /> {f.orientacao}
            </p>
          )}
        </div>
      ) : (
        <p className="px-4 py-3 text-sm text-slate-500">O professor não lançou nota nesta disciplina.</p>
      )}
    </li>
  )
}
