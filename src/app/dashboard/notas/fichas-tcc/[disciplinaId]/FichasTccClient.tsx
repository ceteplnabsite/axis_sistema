"use client"
// Tela + impressão das Fichas de Avaliação do TCC. O professor confere, preenche título/orientador/data e imprime.
// O que o professor digita fica salvo no sistema (fichas_tcc_turma / fichas_tcc_aluno) ao sair do campo.
import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Printer, FileText, Info, Check, Loader2, AlertTriangle } from "lucide-react"
import { CRITERIOS_TCC, notaFinal, notaPonderada } from "@/lib/ficha-tcc"
import { salvarFichaAluno, salvarFichaTurma } from "./actions"

export type AlunoFicha = { matricula: string; nome: string; nota: number; criterios: number[] }
export type AlunoFora = { nome: string; motivo: string }

export type Salvo = { data: string; tituloPadrao: string; titulos: Record<string, string>; orientadores: Record<string, string>; excluidos: string[] }

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const fmt = (n: number) => n.toFixed(1).replace('.', ',')
function dataPorExtenso(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? `${m[3]} de ${MESES[Number(m[2]) - 1]} de ${m[1]}` : '____ de ______________ de ______'
}

export default function FichasTccClient({ disciplinaId, turmaId, turmaNome, curso, orientadorPadrao, aprovados, fora, salvo }: {
  disciplinaId: string; turmaId: string; turmaNome: string; curso: string; orientadorPadrao: string
  aprovados: AlunoFicha[]; fora: AlunoFora[]; salvo: Salvo
}) {
  const [s, setS] = useState<Salvo>(salvo)
  const [gravando, setGravando] = useState<'ok' | 'salvando' | 'erro' | null>(null)
  const [erro, setErro] = useState('')
  // grava no sistema (chamado ao sair do campo / ao marcar)
  const gravar = async (fn: () => Promise<unknown>) => {
    setGravando('salvando')
    try { await fn(); setGravando('ok') } catch (e) { setGravando('erro'); setErro(e instanceof Error ? e.message : 'Não foi possível salvar') }
  }
  const gravarAluno = (m: string, dados: Parameters<typeof salvarFichaAluno>[2]) => gravar(() => salvarFichaAluno(disciplinaId, m, dados))

  const excluidos = useMemo(() => new Set(s.excluidos), [s.excluidos])
  const imprimir = aprovados.filter(a => !excluidos.has(a.matricula))
  const orientador = (m: string) => s.orientadores[m] ?? orientadorPadrao
  // título próprio do aluno; vazio = o título padrão
  const titulo = (m: string) => (s.titulos[m] ?? '').trim() || s.tituloPadrao.trim()

  const alternar = (m: string) => {
    const tirar = !excluidos.has(m)
    setS(x => ({ ...x, excluidos: tirar ? [...x.excluidos, m] : x.excluidos.filter(y => y !== m) }))
    gravarAluno(m, { excluido: tirar })
  }
  const mudar = (campo: 'titulos' | 'orientadores', m: string, v: string) => setS(x => ({ ...x, [campo]: { ...x[campo], [m]: v } }))

  const doImprimir = () => {
    const t = document.title
    document.title = `Fichas-TCC-${turmaNome.replace(/\s+/g, '-')}`
    window.print()
    document.title = t
  }

  return (
    <>
      <style jsx global>{`
        .print-only { display: none; }
        @media print {
          body { background: white !important; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          .ficha-tcc { break-after: page; }
          .ficha-tcc:last-child { break-after: auto; }
        }
      `}</style>

      {/* ───────── Tela ───────── */}
      <div className="no-print max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href={`/dashboard/notas/lancar/${turmaId}`} className="p-2 hover:bg-slate-200 rounded-lg text-slate-400 hover:text-slate-700"><ArrowLeft size={20} /></Link>
            <div>
              <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2"><FileText size={22} className="text-indigo-600" />Fichas de Avaliação do TCC</h1>
              <p className="text-slate-600">Turma {turmaNome}{curso ? ` · ${curso}` : ''}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500 flex items-center gap-1" aria-live="polite">
            {gravando === 'salvando' && <><Loader2 size={14} className="animate-spin" />Salvando…</>}
            {gravando === 'ok' && <><Check size={14} className="text-emerald-600" />Salvo no sistema</>}
            {gravando === 'erro' && <span className="text-rose-600 flex items-center gap-1"><AlertTriangle size={14} />{erro}</span>}
          </span>
          <button onClick={doImprimir} disabled={!imprimir.length}
            className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2.5 rounded-xl font-semibold disabled:opacity-40">
            <Printer size={18} />Imprimir {imprimir.length} ficha{imprimir.length === 1 ? '' : 's'}
          </button>
          </div>
        </div>

        <div className="flex gap-2 text-sm text-slate-600 bg-indigo-50 border border-indigo-100 rounded-xl p-3">
          <Info size={18} className="text-indigo-600 shrink-0 mt-0.5" />
          <p>
            Sai uma ficha para cada aluno <b>aprovado</b> no TCC. A média do aluno é distribuída nos critérios da ficha
            e a nota final da ficha é <b>igual à média</b>. TCC não tem recuperação: média abaixo de 5,0 vai ao Conselho em Dependência.
            Confira o título e o orientador; o que você digitar fica salvo no sistema. Desmarque quem não deve sair.
          </p>
        </div>

        <div className="grid md:grid-cols-[1fr_16rem] gap-4">
          <label className="block text-sm text-slate-600">Título padrão (vale para todos)
            <input value={s.tituloPadrao} onChange={e => setS(x => ({ ...x, tituloPadrao: e.target.value }))} placeholder="Título do TCC"
              onBlur={e => gravar(() => salvarFichaTurma(disciplinaId, { tituloPadrao: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800" />
            <span className="text-xs text-slate-400">Quem tiver outro título, preencha na linha do aluno. Em branco, sai uma linha para escrever à mão.</span>
          </label>
          <label className="block text-sm text-slate-600">Data da apresentação
            <input type="date" value={s.data} onChange={e => { const v = e.target.value; setS(x => ({ ...x, data: v })); gravar(() => salvarFichaTurma(disciplinaId, { dataApresentacao: v })) }}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800" />
            <span className="text-xs text-slate-400">Em branco, sai uma linha para preencher à mão.</span>
          </label>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-left">
              <tr><th className="p-3 w-10"></th><th className="p-3">Aluno(a)</th><th className="p-3 w-24">Nota</th><th className="p-3">Título do TCC</th><th className="p-3 w-56">Orientador(a)</th></tr>
            </thead>
            <tbody>
              {aprovados.map(a => {
                const sai = !excluidos.has(a.matricula)
                return (
                  <tr key={a.matricula} className={`border-t border-slate-100 align-top ${sai ? '' : 'opacity-50'}`}>
                    <td className="p-3"><input type="checkbox" checked={sai} onChange={() => alternar(a.matricula)} aria-label={`Imprimir a ficha de ${a.nome}`} /></td>
                    <td className="p-3">
                      <p className="font-medium text-slate-800">{a.nome}</p>
                      <p className="text-xs text-slate-400">{a.criterios.map(fmt).join(' · ')}</p>
                    </td>
                    <td className="p-3">
                      <span className="font-semibold text-slate-800">{fmt(a.nota)}</span>
                    </td>
                    <td className="p-3"><input value={s.titulos[a.matricula] ?? ''} onChange={e => mudar('titulos', a.matricula, e.target.value)}
                      onBlur={e => gravarAluno(a.matricula, { titulo: e.target.value })} placeholder={s.tituloPadrao.trim() ? `Padrão: ${s.tituloPadrao}` : 'Título do trabalho'}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200" /></td>
                    <td className="p-3"><input value={orientador(a.matricula)} onChange={e => mudar('orientadores', a.matricula, e.target.value)}
                      onBlur={e => gravarAluno(a.matricula, { orientador: e.target.value.trim() === orientadorPadrao ? null : e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200" /></td>
                  </tr>
                )
              })}
              {!aprovados.length && <tr><td colSpan={5} className="p-6 text-center text-slate-500">Nenhum aluno aprovado no TCC desta turma ainda.</td></tr>}
            </tbody>
          </table>
        </div>

        {fora.length > 0 && (
          <div className="text-sm text-slate-600 bg-white rounded-2xl border border-slate-200 p-4">
            <p className="font-semibold text-slate-700 mb-1">Sem ficha ({fora.length})</p>
            <ul className="list-disc pl-5 space-y-0.5">{fora.map(f => <li key={f.nome}>{f.nome} — {f.motivo}</li>)}</ul>
          </div>
        )}
      </div>

      {/* ───────── Impressão: uma ficha por página ───────── */}
      <div className="print-only bg-white text-black">
        {imprimir.map(a => <Ficha key={a.matricula} aluno={a} curso={curso} titulo={titulo(a.matricula)} orientador={orientador(a.matricula)} data={s.data} />)}
      </div>
    </>
  )
}

function Ficha({ aluno, curso, titulo, orientador, data }: { aluno: AlunoFicha; curso: string; titulo: string; orientador: string; data: string }) {
  const final = notaFinal(aluno.criterios)
  const linha = (n = 1) => Array.from({ length: n }, (_, i) => <div key={i} style={{ borderBottom: '1px solid #000', height: '0.75cm' }} />)
  const td: React.CSSProperties = { border: '1px solid #000', padding: '5px 8px' }
  return (
    <div className="ficha-tcc" style={{ fontFamily: 'Arial, Helvetica, sans-serif', fontSize: '11pt', lineHeight: 1.35 }}>
      <div className="flex items-center justify-between gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/ata/cetep.png" alt="CETEP Litoral Norte e Agreste Baiano" style={{ width: '2.3cm' }} />
        <div className="text-center" style={{ fontSize: '9pt', lineHeight: 1.3 }}>
          <p style={{ fontWeight: 700 }}>SECRETARIA DA EDUCAÇÃO DO ESTADO DA BAHIA</p>
          <p>Centro Territorial de Educação Profissional do Litoral Norte e Agreste Baiano - CETEP/LNAB</p>
          <p>Entidade Mantenedora: Governo do Estado da Bahia</p>
          <p>Autorização: Portaria 8677/09 – D.O. 17/04/2009</p>
          <p>Código SEC: 1107927 &nbsp;-&nbsp; Código INEP: 2914983</p>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/ata/governo-bahia.png" alt="Governo do Estado da Bahia" style={{ width: '3cm' }} />
      </div>

      <p className="text-center" style={{ fontWeight: 700, fontSize: '12.5pt', margin: '0.7cm 0 0.5cm' }}>FICHA DE AVALIAÇÃO DE TRABALHO DE CONCLUSÃO DE CURSO (TCC)</p>

      <div style={{ display: 'grid', gap: '4px' }}>
        <p><b style={{ fontWeight: 700 }}>Instituição:</b> Centro Territorial de Educação Profissional do Litoral Norte e Agreste Baiano – CETEP/LNAB</p>
        <p><b style={{ fontWeight: 700 }}>Curso:</b> {curso || '______________________________'}</p>
        <p><b style={{ fontWeight: 700 }}>Aluno(a):</b> {aluno.nome}</p>
        <p><b style={{ fontWeight: 700 }}>Título do TCC:</b> {titulo.trim() || '____________________________________________________________'}</p>
        <p><b style={{ fontWeight: 700 }}>Orientador(a):</b> {orientador.trim() || '______________________________________'}</p>
        <p><b style={{ fontWeight: 700 }}>Data da Apresentação:</b> {dataPorExtenso(data)}</p>
      </div>

      <p className="text-center" style={{ fontWeight: 700, margin: '0.5cm 0 0.2cm' }}>CRITÉRIOS DE AVALIAÇÃO</p>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5pt' }}>
        <thead>
          <tr style={{ background: '#e5e7eb' }}>
            <th style={{ ...td, textAlign: 'left' }}>CRITÉRIO</th>
            <th style={{ ...td, width: '2.6cm', whiteSpace: 'nowrap' }}>NOTA (0-10)</th>
            <th style={{ ...td, width: '1.8cm' }}>PESO</th>
            <th style={{ ...td, width: '2.8cm' }}>NOTA PONDERADA</th>
          </tr>
        </thead>
        <tbody>
          {CRITERIOS_TCC.map((c, i) => (
            <tr key={c.nome}>
              <td style={td}>{c.nome}</td>
              <td style={{ ...td, textAlign: 'center' }}>{fmt(aluno.criterios[i])}</td>
              <td style={{ ...td, textAlign: 'center' }}>{fmt(c.peso)}</td>
              <td style={{ ...td, textAlign: 'center' }}>{fmt(notaPonderada(aluno.criterios[i], c.peso))}</td>
            </tr>
          ))}
          <tr style={{ fontWeight: 700 }}>
            <td style={td} colSpan={3}>NOTA FINAL <span style={{ fontWeight: 400, fontSize: '9pt' }}>(soma das notas ponderadas ÷ 10)</span></td>
            <td style={{ ...td, textAlign: 'center' }}>{fmt(final)}</td>
          </tr>
        </tbody>
      </table>

      <p className="text-center" style={{ fontWeight: 700, margin: '0.5cm 0 0.1cm' }}>COMENTÁRIOS E SUGESTÕES</p>
      {linha(4)}

      <p style={{ fontWeight: 700, marginTop: '0.5cm' }}>Parecer</p>
      <p>( X ) Aprovado(a)</p>
      <p>(&nbsp;&nbsp;&nbsp;) Aprovado(a) com correções</p>
      <p>(&nbsp;&nbsp;&nbsp;) Reprovado(a)</p>

      <div style={{ marginTop: '1.3cm', width: '11cm', marginLeft: 'auto', marginRight: 'auto', textAlign: 'center' }}>
        <div style={{ borderTop: '1px solid #000', paddingTop: '3px' }}>{orientador.trim() || 'Orientador(a)'}</div>
        <div style={{ fontSize: '9.5pt' }}>Orientador(a)</div>
      </div>
    </div>
  )
}
