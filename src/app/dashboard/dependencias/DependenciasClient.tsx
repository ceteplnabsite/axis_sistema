'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw, Search, Download, AlertTriangle, Loader2, Check, Trash2, Info } from 'lucide-react'
import { atualizarComConselho, descartarDependencia, salvarAcompanhamento } from './actions'

type Categoria = 'TCC' | 'BASE' | 'GERAL'
type Situacao = 'PENDENTE' | 'EM_ANDAMENTO' | 'APROVADO' | 'REPROVADO'

export type LinhaDp = {
  id: string; matricula: string; nome: string; turma: string; serie: string | null; modalidade: string | null
  turno: string | null; curso: string | null; disciplina: string; media: number | null; notaRecuperacao: number | null
  categoria: Categoria; situacao: Situacao; professor: string | null; notaDependencia: number | null
  observacao: string | null; conselhoMudou: boolean; semOrigem: boolean; atualizadoEm: string; atualizadoPorNome: string | null
}

const CATEGORIAS: Record<Categoria, { titulo: string; curto: string; cor: string; faixa: string }> = {
  TCC: { titulo: 'TCC (2º e 3º ano)', curto: 'TCC', cor: 'text-violet-800 bg-violet-50 border-violet-200', faixa: 'border-l-violet-500' },
  BASE: { titulo: 'Base comum · Prova Plural', curto: 'Base', cor: 'text-sky-800 bg-sky-50 border-sky-200', faixa: 'border-l-sky-500' },
  GERAL: { titulo: 'Demais disciplinas · 1ª unidade', curto: 'Geral', cor: 'text-amber-800 bg-amber-50 border-amber-200', faixa: 'border-l-amber-500' },
}
const ORDEM_CAT: Categoria[] = ['TCC', 'BASE', 'GERAL']

const SITUACOES: Record<Situacao, { rotulo: string; cor: string }> = {
  PENDENTE: { rotulo: 'Pendente', cor: 'bg-slate-100 text-slate-700 border-slate-300' },
  EM_ANDAMENTO: { rotulo: 'Em andamento', cor: 'bg-blue-50 text-blue-800 border-blue-300' },
  APROVADO: { rotulo: 'Aprovado', cor: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  REPROVADO: { rotulo: 'Reprovado', cor: 'bg-rose-50 text-rose-800 border-rose-300' },
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const fmt = (n: number | null) => (n === null ? '—' : n === -1 ? 'NR' : n.toFixed(1).replace('.', ','))

export default function DependenciasClient({ ano, anos, linhas: iniciais, orientacoes, pendentes }: {
  ano: number; anos: number[]; linhas: LinhaDp[]; orientacoes: Record<Categoria, string>
  pendentes: { novas: number; remover: number; marcar: number; voltaram: number }
}) {
  const router = useRouter()
  const [linhas, setLinhas] = useState(iniciais)
  const [busca, setBusca] = useState('')
  const [categoria, setCategoria] = useState<Categoria | ''>('')
  const [situacao, setSituacao] = useState<Situacao | ''>('')
  const [turma, setTurma] = useState('')
  const [turno, setTurno] = useState('')
  const [salvando, setSalvando] = useState<Record<string, 'salvando' | 'ok' | string>>({})
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [sincronizando, startSync] = useTransition()

  // ao voltar do servidor (depois de atualizar), usa a lista nova
  const [base, setBase] = useState(iniciais)
  if (base !== iniciais) { setBase(iniciais); setLinhas(iniciais) }

  const turmas = useMemo(() => [...new Set(linhas.map(l => l.turma))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })), [linhas])
  const turnos = useMemo(() => [...new Set(linhas.map(l => l.turno ?? '—'))].sort(), [linhas])

  const visiveis = useMemo(() => {
    const q = semAcento(busca.trim())
    return linhas.filter(l =>
      (!categoria || l.categoria === categoria) && (!situacao || l.situacao === situacao) &&
      (!turma || l.turma === turma) && (!turno || (l.turno ?? '—') === turno) &&
      (!q || semAcento(`${l.nome} ${l.matricula} ${l.disciplina} ${l.turma}`).includes(q)))
  }, [linhas, busca, categoria, situacao, turma, turno])

  const resumo = useMemo(() => {
    const porCat: Record<Categoria, number> = { TCC: 0, BASE: 0, GERAL: 0 }
    const porSit: Record<Situacao, number> = { PENDENTE: 0, EM_ANDAMENTO: 0, APROVADO: 0, REPROVADO: 0 }
    linhas.forEach(l => { porCat[l.categoria]++; porSit[l.situacao]++ })
    return { porCat, porSit, alunos: new Set(linhas.map(l => l.matricula)).size, mudou: linhas.filter(l => l.conselhoMudou).length }
  }, [linhas])

  const totalPendente = pendentes.novas + pendentes.remover + pendentes.marcar + pendentes.voltaram
  const plural = (n: number, um: string, varios: string) => `${n} ${n > 1 ? varios : um}`
  const avisoPendentes = [
    pendentes.novas && plural(pendentes.novas, 'DP nova', 'DPs novas'),
    pendentes.remover + pendentes.marcar && plural(pendentes.remover + pendentes.marcar, 'DP desfeita', 'DPs desfeitas'),
    pendentes.voltaram && plural(pendentes.voltaram, 'voltou a ser DP', 'voltaram a ser DP'),
  ].filter(Boolean).join(' · ')

  function sincronizar() {
    setMsg(null)
    startSync(async () => {
      try {
        const r = await atualizarComConselho(ano)
        const partes = [`${r.total} DPs no Conselho`]
        if (r.novas) partes.push(`${r.novas} nova${r.novas > 1 ? 's' : ''} na lista`)
        if (r.removidas) partes.push(`${r.removidas} tirada${r.removidas > 1 ? 's' : ''} (o Conselho desfez)`)
        if (r.marcadas) partes.push(`${r.marcadas} marcada${r.marcadas > 1 ? 's' : ''} para conferir`)
        setMsg({ tipo: 'ok', texto: `Lista atualizada: ${partes.join(' · ')}.` })
        router.refresh()
      } catch (e) {
        setMsg({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível atualizar.' })
      }
    })
  }

  async function salvar(id: string, dados: Parameters<typeof salvarAcompanhamento>[1]) {
    setLinhas(ls => ls.map(l => (l.id === id ? { ...l, ...dados } as LinhaDp : l)))
    setSalvando(s => ({ ...s, [id]: 'salvando' }))
    try {
      const r = await salvarAcompanhamento(id, dados)
      setLinhas(ls => ls.map(l => (l.id === id ? { ...l, atualizadoEm: r.atualizadoEm, atualizadoPorNome: r.atualizadoPorNome } : l)))
      setSalvando(s => ({ ...s, [id]: 'ok' }))
    } catch (e) {
      setSalvando(s => ({ ...s, [id]: e instanceof Error ? e.message : 'Erro ao salvar' }))
    }
  }

  async function descartar(l: LinhaDp) {
    try {
      await descartarDependencia(l.id)
      setLinhas(ls => ls.filter(x => x.id !== l.id))
    } catch (e) {
      setSalvando(s => ({ ...s, [l.id]: e instanceof Error ? e.message : 'Erro' }))
    }
  }

  function baixarPlanilha() {
    const cab = ['Matrícula', 'Estudante', 'Turma de origem', 'Série', 'Modalidade', 'Turno', 'Disciplina', 'Tipo', 'Média', 'Recuperação',
      'Situação', 'Professor', 'Nota da DP', 'Observação', 'Conselho mudou']
    const linhasCsv = visiveis.map(l => [l.matricula, l.nome, l.turma, l.serie ?? '', l.modalidade ?? '', l.turno ?? '', l.disciplina,
      CATEGORIAS[l.categoria].curto, fmt(l.media), fmt(l.notaRecuperacao), SITUACOES[l.situacao].rotulo, l.professor ?? '',
      l.notaDependencia === null ? '' : fmt(l.notaDependencia), l.observacao ?? '', l.conselhoMudou ? 'sim' : ''])
    const csv = [cab, ...linhasCsv].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url; a.download = `dependencias-${ano}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      {/* Atualizar com o Conselho */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex-1 text-sm text-slate-600">
          {anos.length > 1 && (
            <span className="mr-3">
              Conselho de{' '}
              <select value={ano} onChange={e => router.push(`/dashboard/dependencias?ano=${e.target.value}`)}
                className="font-semibold text-slate-900 border border-slate-300 rounded-md px-1.5 py-0.5">
                {anos.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </span>
          )}
          {totalPendente > 0 ? (
            <span className="text-amber-800">
              <AlertTriangle className="inline w-4 h-4 mr-1 -mt-0.5" />
              O Conselho mudou desde a última atualização: <b>{avisoPendentes}</b>. Clique em atualizar.
            </span>
          ) : linhas.length ? (
            <span><Check className="inline w-4 h-4 mr-1 -mt-0.5 text-emerald-600" />A lista está igual ao Conselho de {ano}.</span>
          ) : (
            <span>Nenhuma DP de {ano} na lista ainda.</span>
          )}
          <span className="block text-xs text-slate-400 mt-1">
            A lista guarda uma cópia de cada DP (aluno, turma, disciplina, média). Ela continua aqui no ano seguinte, mesmo quando as turmas forem encerradas.
          </span>
        </div>
        <button onClick={sincronizar} disabled={sincronizando}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60">
          {sincronizando ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Atualizar com o Conselho
        </button>
      </div>
      {msg && (
        <div className={`rounded-xl border px-4 py-2.5 text-sm ${msg.tipo === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>{msg.texto}</div>
      )}

      {linhas.length > 0 && (
        <>
          {/* Resumo */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
            <Cartao rotulo="DPs" valor={linhas.length} />
            <Cartao rotulo="Estudantes" valor={resumo.alunos} />
            {ORDEM_CAT.map(c => (
              <Cartao key={c} rotulo={CATEGORIAS[c].curto} valor={resumo.porCat[c]} ativo={categoria === c}
                onClick={() => setCategoria(categoria === c ? '' : c)} />
            ))}
            {(['PENDENTE', 'APROVADO', 'REPROVADO'] as Situacao[]).map(s => (
              <Cartao key={s} rotulo={SITUACOES[s].rotulo} valor={resumo.porSit[s]} ativo={situacao === s}
                onClick={() => setSituacao(situacao === s ? '' : s)} />
            ))}
          </div>

          {/* Filtros */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap gap-2 items-center">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar estudante, matrícula ou disciplina"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <Filtro valor={categoria} onChange={v => setCategoria(v as Categoria | '')} todos="Todos os tipos"
              opcoes={ORDEM_CAT.map(c => [c, CATEGORIAS[c].titulo])} />
            <Filtro valor={turma} onChange={setTurma} todos="Todas as turmas" opcoes={turmas.map(t => [t, t])} />
            <Filtro valor={turno} onChange={setTurno} todos="Todos os turnos" opcoes={turnos.map(t => [t, t])} />
            <Filtro valor={situacao} onChange={v => setSituacao(v as Situacao | '')} todos="Todas as situações"
              opcoes={(Object.keys(SITUACOES) as Situacao[]).map(s => [s, SITUACOES[s].rotulo])} />
            <button onClick={baixarPlanilha} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50">
              <Download className="w-4 h-4" /> Planilha ({visiveis.length})
            </button>
          </div>

          {resumo.mudou > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
              <AlertTriangle className="inline w-4 h-4 mr-1 -mt-0.5" />
              {resumo.mudou} DP{resumo.mudou > 1 ? 's' : ''} já tinha{resumo.mudou > 1 ? 'm' : ''} acompanhamento e o Conselho tirou depois.
              Confira e, se for o caso, descarte.
            </div>
          )}

          {/* Listas por tipo */}
          {ORDEM_CAT.map(c => {
            const doTipo = visiveis.filter(l => l.categoria === c)
            if (!doTipo.length) return null
            return (
              <section key={c} className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${CATEGORIAS[c].faixa} overflow-hidden`}>
                <div className="px-4 py-3 border-b border-slate-100">
                  <h2 className="font-bold text-slate-900">{CATEGORIAS[c].titulo} <span className="text-slate-400 font-normal">· {doTipo.length}</span></h2>
                  <p className="text-xs text-slate-500 mt-0.5"><Info className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />Recomendação dada ao estudante: {orientacoes[c]}</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1100px] table-fixed text-sm">
                    <colgroup>
                      <col className="w-[19%]" /><col className="w-[10%]" /><col className="w-[15%]" /><col className="w-[8%]" />
                      <col className="w-[10%]" /><col className="w-[13%]" /><col className="w-[7%]" /><col className="w-[18%]" />
                    </colgroup>
                    <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
                      <tr>
                        <th className="text-left px-4 py-2">Estudante</th>
                        <th className="text-left px-2 py-2">Turma (origem)</th>
                        <th className="text-left px-2 py-2">Disciplina</th>
                        <th className="text-center px-2 py-2" title="Média anual · recuperação">Média · Rec.</th>
                        <th className="text-left px-2 py-2">Situação</th>
                        <th className="text-left px-2 py-2">Professor</th>
                        <th className="text-center px-2 py-2">Nota DP</th>
                        <th className="text-left px-2 py-2">Observação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {doTipo.map(l => (
                        <Linha key={l.id} l={l} estado={salvando[l.id]} onSalvar={d => salvar(l.id, d)} onDescartar={() => descartar(l)} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )
          })}
          {!visiveis.length && <p className="text-center text-sm text-slate-500 py-8">Nenhuma DP com esses filtros.</p>}
        </>
      )}
    </div>
  )
}

function Cartao({ rotulo, valor, ativo, onClick }: { rotulo: string; valor: number; ativo?: boolean; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={`text-left rounded-xl border px-3 py-2.5 bg-white ${ativo ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200'} ${onClick ? 'hover:border-slate-400' : ''}`}>
      <div className="text-2xl font-bold text-slate-900 tabular-nums">{valor}</div>
      <div className="text-xs text-slate-500">{rotulo}</div>
    </Tag>
  )
}

function Filtro({ valor, onChange, todos, opcoes }: { valor: string; onChange: (v: string) => void; todos: string; opcoes: [string, string][] }) {
  return (
    <select value={valor} onChange={e => onChange(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 text-sm bg-white">
      <option value="">{todos}</option>
      {opcoes.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
    </select>
  )
}

function Linha({ l, estado, onSalvar, onDescartar }: {
  l: LinhaDp; estado?: string; onSalvar: (d: Parameters<typeof salvarAcompanhamento>[1]) => void; onDescartar: () => void
}) {
  const [nota, setNota] = useState(l.notaDependencia === null ? '' : String(l.notaDependencia).replace('.', ','))
  const salvarNota = () => {
    const t = nota.trim().replace(',', '.')
    const n = t === '' ? null : Number(t)
    if (n !== null && (!Number.isFinite(n) || n < 0 || n > 10)) { setNota(l.notaDependencia === null ? '' : String(l.notaDependencia).replace('.', ',')); return }
    if (n !== l.notaDependencia) onSalvar({ notaDependencia: n })
  }
  return (
    <tr className={l.conselhoMudou ? 'bg-amber-50/60' : ''}>
      <td className="px-4 py-2 align-top">
        <div className="font-medium text-slate-900">{l.nome}</div>
        <div className="text-xs text-slate-400">{l.matricula}</div>
        {l.conselhoMudou && (
          <div className="mt-1 text-xs text-amber-800 flex items-center gap-2">
            <span><AlertTriangle className="inline w-3.5 h-3.5 -mt-0.5" /> O Conselho tirou esta DP</span>
            <button onClick={onDescartar} className="inline-flex items-center gap-1 underline hover:text-rose-700"><Trash2 className="w-3 h-3" />descartar</button>
          </div>
        )}
      </td>
      <td className="px-2 py-2 align-top">
        <div className="text-slate-800">{l.turma}</div>
        <div className="text-xs text-slate-400">{[l.turno, l.modalidade].filter(Boolean).join(' · ')}</div>
      </td>
      <td className="px-2 py-2 align-top text-slate-800">{l.disciplina}</td>
      <td className="px-2 py-2 align-top text-center tabular-nums text-slate-700 whitespace-nowrap">{fmt(l.media)} · {fmt(l.notaRecuperacao)}</td>
      <td className="px-2 py-2 align-top">
        <select value={l.situacao} onChange={e => onSalvar({ situacao: e.target.value })}
          className={`px-2 py-1 rounded-md border text-xs font-semibold ${SITUACOES[l.situacao].cor}`}>
          {(Object.keys(SITUACOES) as Situacao[]).map(s => <option key={s} value={s}>{SITUACOES[s].rotulo}</option>)}
        </select>
      </td>
      <td className="px-2 py-2 align-top">
        <input defaultValue={l.professor ?? ''} placeholder="—" onBlur={e => { if ((e.target.value.trim() || null) !== l.professor) onSalvar({ professor: e.target.value }) }}
          className="w-full px-2 py-1 rounded-md border border-slate-200 text-sm focus:border-slate-400" />
      </td>
      <td className="px-2 py-2 align-top text-center">
        <input value={nota} onChange={e => setNota(e.target.value)} onBlur={salvarNota} inputMode="decimal" placeholder="—"
          className="w-14 px-2 py-1 rounded-md border border-slate-200 text-sm text-center tabular-nums focus:border-slate-400" />
      </td>
      <td className="px-2 py-2 align-top">
        <textarea defaultValue={l.observacao ?? ''} rows={1} placeholder="—"
          onBlur={e => { if ((e.target.value.trim() || null) !== l.observacao) onSalvar({ observacao: e.target.value }) }}
          className="w-full px-2 py-1 rounded-md border border-slate-200 text-sm resize-y focus:border-slate-400" />
        <div className="text-[11px] h-4 mt-0.5">
          {estado === 'salvando' && <span className="text-slate-400">salvando…</span>}
          {estado === 'ok' && <span className="text-emerald-600">salvo{l.atualizadoPorNome ? ` · ${l.atualizadoPorNome.split(' ')[0]}` : ''}</span>}
          {estado && estado !== 'salvando' && estado !== 'ok' && <span className="text-rose-600">{estado}</span>}
        </div>
      </td>
    </tr>
  )
}
