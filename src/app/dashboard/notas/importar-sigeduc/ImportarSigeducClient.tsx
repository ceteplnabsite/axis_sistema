"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { AlertTriangle, ArrowLeft, ArrowRightLeft, BookOpen, CheckCircle2, Download, Loader2, LogIn, LogOut, RefreshCw, Save, UserPlus, X } from "lucide-react"
import { DIFERENCA_GRANDE, ORIGEM_SIGEDUC, TIPO_MENSAGEM, TIPO_RECEBIDO, casarNomes, codigoTurmaSigeduc, nomesDosDados, notaSigeduc, validarDadosSigeduc, type DadosSigeduc } from "@/lib/sigeduc"
import { mediaDasUnidades, NOTA_MINIMA, semRecuperacao, unidadesFaltando } from "@/lib/conselho"
import { alertasAbertos, aplicarMudancasTurma, desmarcarNotaAlterada, identificarEstudante, marcarNotaAlterada, notasAtuais, planejarMudancasTurma, procurarTurma, verificarMatricula, type AlunoAxis, type PlanoMudancas, type ResultadoMatricula, type TurmaCandidata } from "./actions"

type Unid = '1' | '2' | '3'
type Linha = {
  chave: string; unidade: Unid; nome: string; matricula: string | null
  axis: number | null; sigeduc: number | null; inf: boolean
  tipo: 'igual' | 'nova' | 'alterar' | 'vazia' | 'nao_achado' | 'ambiguo'
  /** diferença de DIFERENCA_GRANDE pontos ou mais: pode ter sido alterada no SIGEduc por outra pessoa */
  grande?: boolean
}

/** Recuperação (coluna "Rec. Final" do SIGEduc) */
type LinhaRec = {
  chave: string; nome: string; matricula: string | null
  axis: number | null; sigeduc: number
  /** o que será gravado: a nota, ou -1 (Não realizou) quando o SIGEduc tem 0,0 e o professor aceita a sugestão */
  valor: number
  tipo: 'igual' | 'nova' | 'alterar' | 'nao_aplica' | 'nao_achado' | 'ambiguo'
  motivo?: string
}

const fmt = (v: number | null) => (v === null ? '—' : v === -1 ? 'NR' : v.toFixed(1).replace('.', ','))

/** Pode receber nota de recuperação? (mesma regra da tela de Recuperação; null = pode) */
function motivoSemRecuperacao(disciplina: string, semestral: boolean, n: { nota1: number | null; nota2: number | null; nota3: number | null }, status: string | null) {
  if (semRecuperacao(disciplina)) return 'TCC não tem recuperação'
  if (status === 'DESISTENTE') return 'desistente no Áxis'
  const falta = unidadesFaltando(n, semestral)
  if (falta.length) return `falta a nota da ${falta.map(u => `${u}ª`).join(' e ')} unidade no Áxis`
  if (mediaDasUnidades(n, semestral) >= NOTA_MINIMA) return 'aprovado(a) pelas unidades no Áxis'
  return null
}

/** Aceita dados do SIGEduc; quando o próprio Áxis roda localmente (teste), aceita também páginas do localhost */
const origemPermitida = (origem: string) =>
  origem === ORIGEM_SIGEDUC || (window.location.hostname === 'localhost' && /^http:\/\/localhost(:\d+)?$/.test(origem))

export default function ImportarSigeducClient() {
  const [dados, setDados] = useState<DadosSigeduc | null>(null)
  const [candidatas, setCandidatas] = useState<TurmaCandidata[] | null>(null)
  const [turmaId, setTurmaId] = useState('')
  const [disciplinaId, setDisciplinaId] = useState('')
  const [axis, setAxis] = useState<{ semestral: boolean; turma: string; disciplina: string; encerrada: boolean; alunos: AlunoAxis[] } | null>(null)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [mostrarTodas, setMostrarTodas] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [salvo, setSalvo] = useState<string | null>(null)
  const [mudancas, setMudancas] = useState<PlanoMudancas | null>(null)
  const [sairMarcados, setSairMarcados] = useState<Set<string>>(new Set())
  const [alertas, setAlertas] = useState<Set<string>>(new Set()) // `${matricula}|${unidade}` já marcados como alterados no SIGEduc
  const [marcando, setMarcando] = useState<string | null>(null)
  // diferença grande: o professor decide — manter o Áxis (padrão), usar o SIGEduc ou digitar a nota verdadeira
  const [escolha, setEscolha] = useState<Record<string, { modo: 'axis' | 'sigeduc' | 'manual'; texto?: string }>>({})
  const [identificar, setIdentificar] = useState<{ nome: string; matricula: string; resultado?: ResultadoMatricula; ocupado?: boolean; erro?: string; usarNomeSigeduc?: boolean } | null>(null)
  const [aplicandoMud, setAplicandoMud] = useState(false)
  const [confirmMud, setConfirmMud] = useState(false)
  const [conferiLista, setConferiLista] = useState(false)
  const [marcadasRec, setMarcadasRec] = useState<Set<string>>(new Set())
  // 0,0 no SIGEduc: por padrão vira "Não realizou" (o aluno pode não ter vindo); aqui ficam os que são zero de verdade
  const [zeroDeVerdade, setZeroDeVerdade] = useState<Set<string>>(new Set())

  // 1. Recebe a tabela do SIGEduc (enviada pelo botão "Enviar ao Áxis")
  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (!origemPermitida(e.origin) || !e.data || e.data.tipo !== TIPO_MENSAGEM) return
      const ok = validarDadosSigeduc(e.data.dados)
      ;(e.source as Window | null)?.postMessage({ tipo: TIPO_RECEBIDO }, { targetOrigin: e.origin })
      if (!ok) { setErro('Os dados recebidos do SIGEduc estão num formato inesperado. Nada foi alterado.'); return }
      setDados(atual => (atual && JSON.stringify(atual) === JSON.stringify(ok) ? atual : ok))
    }
    window.addEventListener('message', ouvir)
    return () => window.removeEventListener('message', ouvir)
  }, [])

  // 2. Encontra a turma do Áxis com os mesmos estudantes
  useEffect(() => {
    if (!dados) return
    setCarregando(true); setErro(null); setSalvo(null)
    const nomes = nomesDosDados(dados)
    procurarTurma(nomes, dados.componente).then(r => {
      if ('erro' in r) { setErro(r.erro); return }
      setCandidatas(r.candidatas)
      const melhor = r.candidatas[0]
      if (!melhor) { setErro('Nenhuma turma sua no Áxis tem os estudantes desta tabela do SIGEduc.'); return }
      setTurmaId(melhor.turmaId)
      setDisciplinaId(melhor.disciplinas[0]?.id ?? '')
    }).finally(() => setCarregando(false))
  }, [dados])

  const carregarNotas = useCallback((id: string) => {
    alertasAbertos(id).then(r => { if (!('erro' in r)) setAlertas(new Set(r.map(a => `${a.matricula}|${a.unidade}`))) })
    setCarregando(true); setAxis(null)
    notasAtuais(id).then(r => { if ('erro' in r) setErro(r.erro); else setAxis(r) }).finally(() => setCarregando(false))
  }, [])

  // 3. Notas atuais da disciplina escolhida
  useEffect(() => { if (disciplinaId) carregarNotas(disciplinaId) }, [disciplinaId, carregarNotas])

  // 3b. Mudanças de turma: o SIGEduc manda (quem não está na lista sai; quem está e vem de outra turma entra)
  const planejar = useCallback(() => {
    if (!dados || !disciplinaId) return
    const nomes = nomesDosDados(dados)
    setMudancas(null); setConferiLista(false)
    planejarMudancasTurma(disciplinaId, nomes).then(r => { if ('erro' in r) setErro(r.erro); else { setMudancas(r); setSairMarcados(new Set(r.sair.map(x => x.matricula))) } })
  }, [dados, disciplinaId])
  useEffect(() => { planejar() }, [planejar])

  const aplicarMudancas = async () => {
    if (!mudancas) return
    setAplicandoMud(true); setErro(null)
    const r = await aplicarMudancasTurma(disciplinaId, mudancas.entrar.map(e => e.matricula), mudancas.sair.filter(s => sairMarcados.has(s.matricula)).map(s => s.matricula), conferiLista)
    setAplicandoMud(false); setConfirmMud(false)
    if ('erro' in r) { setErro(r.erro); return }
    const partes: string[] = []
    if (r.entraram) partes.push(`${r.entraram} ${r.entraram === 1 ? 'estudante entrou' : 'estudantes entraram'} na turma (${r.notasMovidas} ${r.notasMovidas === 1 ? 'nota trazida' : 'notas trazidas'})`)
    if (r.sairam) partes.push(`${r.sairam} ${r.sairam === 1 ? 'estudante foi' : 'estudantes foram'} para Transferidos / Evasão`)
    setSalvo(`Mudanças de turma aplicadas: ${partes.join('; ')}. Confira as notas abaixo.`)
    carregarNotas(disciplinaId); planejar()
  }

  // Estudante do SIGEduc que o Áxis não reconheceu: o professor informa a matrícula
  const conferirMatricula = async () => {
    if (!identificar) return
    setIdentificar({ ...identificar, ocupado: true, erro: undefined, resultado: undefined })
    const r = await verificarMatricula(disciplinaId, identificar.matricula)
    setIdentificar(i => i && ('erro' in r ? { ...i, ocupado: false, erro: r.erro } : { ...i, ocupado: false, resultado: r }))
  }
  const confirmarIdentificacao = async () => {
    if (!identificar?.resultado) return
    setIdentificar({ ...identificar, ocupado: true, erro: undefined })
    const r = await identificarEstudante(disciplinaId, identificar.nome, identificar.resultado.matricula, identificar.usarNomeSigeduc ?? true)
    if ('erro' in r) { setIdentificar(i => i && { ...i, ocupado: false, erro: r.erro }); return }
    setIdentificar(null); setErro(null); setSalvo(r.mensagem)
    carregarNotas(disciplinaId); planejar()
  }

  const turmaSel = candidatas?.find(c => c.turmaId === turmaId)

  // 4. Comparação unidade por unidade
  const comparacao = useMemo(() => {
    if (!dados || !axis) return null
    const unidadesAxis: Unid[] = axis.semestral ? ['1', '2'] : ['1', '2', '3']
    // ligação rígida: cada estudante do Áxis recebe no máximo um nome; dúvida nunca é aplicada
    const casamento = casarNomes(nomesDosDados(dados), axis.alunos)
    const porMatricula = new Map(axis.alunos.map(a => [a.matricula, a]))
    const linhas: Linha[] = []
    const vistos = new Set<string>()
    for (const u of unidadesAxis) {
      for (const l of dados.unidades[u] ?? []) {
        const c = casamento.get(l.nome)
        const sig = notaSigeduc(l.nota)
        if (!c || 'ambiguo' in c) { linhas.push({ chave: `${u}|${l.nome}`, unidade: u, nome: l.nome, matricula: null, axis: null, sigeduc: sig, inf: false, tipo: c ? 'ambiguo' : 'nao_achado' }); continue }
        const a = porMatricula.get(c.matricula)!
        vistos.add(a.matricula)
        const atual = u === '1' ? a.n1 : u === '2' ? a.n2 : a.n3
        const inf = u === '1' ? a.inf1 : u === '2' ? a.inf2 : a.inf3
        const tipo: Linha['tipo'] = sig === null ? 'vazia' : atual === null ? 'nova' : Math.abs(atual - sig) < 0.05 ? 'igual' : 'alterar'
        const grande = tipo === 'alterar' && atual !== null && sig !== null && Math.abs(atual - sig) >= DIFERENCA_GRANDE - 0.001
        linhas.push({ chave: `${u}|${a.matricula}`, unidade: u, nome: a.nome, matricula: a.matricula, axis: atual, sigeduc: sig, inf, tipo, grande })
      }
    }
    const foraDoSigeduc = axis.alunos.filter(a => !vistos.has(a.matricula))
    const ignoradas = (Object.keys(dados.unidades) as Unid[]).filter(u => !unidadesAxis.includes(u) && (dados.unidades[u] ?? []).some(l => l.nota))
    return { linhas, unidadesAxis, foraDoSigeduc, ignoradas, casamento }
  }, [dados, axis])

  // por padrão, todas as notas novas e alterações vêm marcadas
  useEffect(() => {
    // diferença grande NÃO vem marcada: a nota do Áxis fica até o professor decidir
    if (comparacao) setMarcadas(new Set(comparacao.linhas.filter(l => (l.tipo === 'nova' || l.tipo === 'alterar') && !l.grande).map(l => l.chave)))
    setEscolha({})
    // recuperação: tudo que veio do SIGEduc vem marcado (só vale para quem pode fazer recuperação)
    setMarcadasRec(new Set((dados?.recuperacao ?? []).filter(l => notaSigeduc(l.nota) !== null).map(l => {
      const c = comparacao?.casamento.get(l.nome)
      return c && !('ambiguo' in c) ? `r|${c.matricula}` : ''
    }).filter(Boolean)))
  }, [comparacao, dados])

  const numeroDigitado = (t?: string) => {
    const v = Number((t ?? '').trim().replace(',', '.'))
    return (t ?? '').trim() !== '' && !isNaN(v) && v >= 0 && v <= 10 ? Math.round(v * 10) / 10 : null
  }
  /** valor que será gravado para a linha, ou null se ela não muda nada */
  const valorASalvar = (l: Linha): number | null => {
    if (!l.matricula) return null
    if (l.grande) {
      const e = escolha[l.chave]
      if (!e || e.modo === 'axis') return null
      const v = e.modo === 'sigeduc' ? l.sigeduc : numeroDigitado(e.texto)
      return v !== null && (l.axis === null || Math.abs(v - l.axis) >= 0.05) ? v : null
    }
    return marcadas.has(l.chave) && l.sigeduc !== null ? l.sigeduc : null
  }

  /** notas das unidades como ficarão depois de salvar o que está marcado (para saber quem vai para a recuperação) */
  const unidadesDepois = (a: AlunoAxis) => {
    const n = { nota1: a.n1, nota2: a.n2, nota3: a.n3 }
    for (const l of comparacao?.linhas ?? []) {
      if (l.matricula !== a.matricula) continue
      const v = valorASalvar(l)
      if (v !== null) n[`nota${l.unidade}` as 'nota1' | 'nota2' | 'nota3'] = v
    }
    return n
  }

  // 4b. Recuperação: "Rec. Final" do SIGEduc × nota de recuperação do Áxis
  const linhasRec: LinhaRec[] = (() => {
    if (!dados?.recuperacao || !axis || !comparacao) return []
    const porMatricula = new Map(axis.alunos.map(a => [a.matricula, a]))
    const out: LinhaRec[] = []
    for (const l of dados.recuperacao) {
      const sig = notaSigeduc(l.nota)
      if (sig === null) continue
      const c = comparacao.casamento.get(l.nome)
      if (!c || 'ambiguo' in c) { out.push({ chave: `r|${l.nome}`, nome: l.nome, matricula: null, axis: null, sigeduc: sig, valor: sig, tipo: c ? 'ambiguo' : 'nao_achado' }); continue }
      const a = porMatricula.get(c.matricula)!
      const chave = `r|${a.matricula}`
      const valor = sig === 0 && !zeroDeVerdade.has(chave) ? -1 : sig
      const motivo = motivoSemRecuperacao(axis.disciplina, axis.semestral, unidadesDepois(a), a.status)
      const tipo: LinhaRec['tipo'] = motivo ? 'nao_aplica' : a.rec === null ? 'nova' : Math.abs(a.rec - valor) < 0.05 ? 'igual' : 'alterar'
      out.push({ chave, nome: a.nome, matricula: a.matricula, axis: a.rec, sigeduc: sig, valor, tipo, motivo: motivo ?? undefined })
    }
    return out
  })()
  const recASalvar = linhasRec.filter(l => (l.tipo === 'nova' || l.tipo === 'alterar') && marcadasRec.has(l.chave))

  const aplicar = async () => {
    if (!comparacao || !axis) return
    setSalvando(true); setErro(null)
    const mudancas = comparacao.linhas.filter(l => valorASalvar(l) !== null).map(l => ({ ...l, sigeduc: valorASalvar(l) }))
    const recs = recASalvar
    const porAluno = new Map<string, AlunoAxis>(axis.alunos.map(a => [a.matricula, a]))
    const linhasApi = [...new Set(mudancas.map(m => m.matricula!))].map(mat => {
      const a = porAluno.get(mat)!
      const nova = { n1: a.n1, n2: a.n2, n3: a.n3 }
      for (const m of mudancas.filter(x => x.matricula === mat)) nova[`n${m.unidade}` as 'n1' | 'n2' | 'n3'] = m.sigeduc
      const s = (v: number | null) => (v === null ? '' : String(v))
      // a marca de Infrequente do Áxis é mantida como está
      return { estudanteId: mat, disciplinaId, nota1: s(nova.n1), nota2: s(nova.n2), nota3: s(nova.n3),
        isDesistente: false, isDesistenteUnid1: a.inf1, isDesistenteUnid2: a.inf2, isDesistenteUnid3: a.inf3 }
    })
    try {
      const partes: string[] = []
      if (linhasApi.length) {
        const r = await fetch('/api/notas/lancar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notas: linhasApi, contexto: 'SIGEDUC' }) })
        const body = await r.json().catch(() => ({}))
        if (!r.ok) { setErro(body.message || 'Não foi possível salvar. Nada foi alterado.'); return }
        partes.push(`${mudancas.length} nota${mudancas.length > 1 ? 's' : ''} de unidade de ${linhasApi.length} estudante${linhasApi.length > 1 ? 's' : ''}`)
      }
      if (recs.length) {
        // depois das unidades: confere de novo no Áxis quem está mesmo em recuperação (a média pode ter mudado)
        const atual = await notasAtuais(disciplinaId)
        if ('erro' in atual) { setErro(`${partes.length ? 'As notas das unidades foram salvas, mas ' : ''}não foi possível conferir a recuperação: ${atual.erro}`); return }
        const porMat = new Map(atual.alunos.map(a => [a.matricula, a]))
        const enviar: { notaId: string; notaRecuperacao: number }[] = []
        let fora = 0
        for (const l of recs) {
          const a = porMat.get(l.matricula!)
          if (!a?.notaId || a.status === 'APROVADO' || motivoSemRecuperacao(atual.disciplina, atual.semestral, { nota1: a.n1, nota2: a.n2, nota3: a.n3 }, a.status)) { fora++; continue }
          enviar.push({ notaId: a.notaId, notaRecuperacao: l.valor })
        }
        if (enviar.length) {
          const r = await fetch('/api/notas/recuperacao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notas: enviar, contexto: 'SIGEDUC' }) })
          const body = await r.json().catch(() => ({}))
          if (!r.ok) { setErro(`${partes.length ? 'As notas das unidades foram salvas, mas a recuperação não: ' : ''}${body.message || 'não foi possível salvar a recuperação.'}`); carregarNotas(disciplinaId); return }
          partes.push(`${enviar.length} nota${enviar.length > 1 ? 's' : ''} de recuperação`)
        }
        if (fora) partes.push(`${fora} de recuperação não ${fora > 1 ? 'foram salvas' : 'foi salva'} (o aluno não está em recuperação no Áxis)`)
      }
      setSalvo(`Salvo em ${axis.disciplina} (${axis.turma}): ${partes.join('; ')}.`)
      setConfirmando(false)
      carregarNotas(disciplinaId)
    } finally { setSalvando(false) }
  }

  const resumo = (u: Unid) => {
    const ls = comparacao?.linhas.filter(l => l.unidade === u) ?? []
    const c = (t: Linha['tipo']) => ls.filter(l => l.tipo === t).length
    return { total: ls.length, igual: c('igual'), nova: c('nova'), alterar: c('alterar'), vazia: c('vazia'), nao: c('nao_achado') + c('ambiguo') }
  }
  const qtdMarcadas = (comparacao?.linhas.filter(l => valorASalvar(l) !== null).length ?? 0) + recASalvar.length
  const grandes = comparacao?.linhas.filter(l => l.grande) ?? []

  const marcarAlterada = async (l: Linha) => {
    if (!l.matricula) return
    setMarcando(l.chave); setErro(null)
    const r = await marcarNotaAlterada(disciplinaId, l.matricula, Number(l.unidade), l.axis, l.sigeduc)
    setMarcando(null)
    if ('erro' in r) { setErro(r.erro); return }
    setAlertas(s => new Set(s).add(`${l.matricula}|${l.unidade}`))
  }
  const desmarcarAlterada = async (l: Linha) => {
    if (!l.matricula) return
    setMarcando(l.chave); setErro(null)
    const r = await desmarcarNotaAlterada(disciplinaId, l.matricula, Number(l.unidade))
    setMarcando(null)
    if ('erro' in r) { setErro(r.erro); return }
    setAlertas(s => { const n = new Set(s); n.delete(`${l.matricula}|${l.unidade}`); return n })
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white shadow-sm border-b border-slate-300 -mx-4 -mt-4 md:-mx-8 md:-mt-8 mb-6 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link href="/dashboard/notas" className="p-2 hover:bg-slate-200 rounded-lg text-slate-400 hover:text-slate-700"><ArrowLeft size={20} /></Link>
            <div>
              <h1 className="text-xl font-semibold text-slate-800">Importar notas do SIGEduc</h1>
              <p className="text-sm text-slate-500">Confira as diferenças antes de salvar. Nada muda no SIGEduc.</p>
            </div>
          </div>
          <Link href="/dashboard/notas/importar-sigeduc/instalar" className="flex items-center gap-2 text-sm text-indigo-700 hover:underline"><Download size={16} /> Instalar o botão</Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto space-y-5 pb-24">
        {!dados && (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-indigo-500 animate-spin mx-auto" />
            <p className="font-medium text-slate-800">Aguardando os dados do SIGEduc…</p>
            <p className="text-sm text-slate-500 max-w-lg mx-auto">
              No SIGEduc, abra a tela <b>Lançar Notas para Avaliações das Unidades</b> da turma e clique no favorito <b>Enviar ao Áxis</b>.
              Se ainda não tem o botão, <Link href="/dashboard/notas/importar-sigeduc/instalar" className="text-indigo-700 underline">veja como instalar</Link>.
            </p>
          </div>
        )}

        {dados && dados.recuperacao && !dados.botao && (
          <p className="text-sm text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3 flex items-start gap-2">
            <Download size={16} className="shrink-0 mt-0.5" />
            <span>Dica: <Link href="/dashboard/notas/importar-sigeduc/instalar" className="underline font-medium">instale o botão mais uma vez</Link>. A versão nova se atualiza sozinha e você não precisa mais reinstalar.</span>
          </p>
        )}
        {erro && <p role="alert" className="text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">{erro}</p>}
        {salvo && <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center gap-2"><CheckCircle2 size={16} /> {salvo}</p>}

        {dados && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 grid md:grid-cols-2 gap-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Lido do SIGEduc</p>
              <p className="mt-1 font-semibold text-slate-900">{codigoTurmaSigeduc(dados.turma)}</p>
              <p className="text-sm text-slate-600">{dados.componente}</p>
              <p className="text-xs text-slate-500 mt-1">
                Unidades na página: {(Object.keys(dados.unidades) as Unid[]).map(u => `${u}ª (${(dados.unidades[u] ?? []).filter(l => l.nota).length} notas)`).join(' · ')}
                {dados.recuperacao && <> · Recuperação ({dados.recuperacao.filter(l => l.nota).length} notas)</>}
              </p>
            </div>
            <div className="space-y-3">
              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Turma no Áxis</span>
                <select value={turmaId} onChange={e => { setTurmaId(e.target.value); const c = candidatas?.find(x => x.turmaId === e.target.value); setDisciplinaId(c?.disciplinas[0]?.id ?? '') }}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                  {candidatas?.map(c => <option key={c.turmaId} value={c.turmaId}>{c.turma} — {c.batem} de {c.totalAxis} estudantes batem</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Disciplina no Áxis</span>
                <select value={disciplinaId} onChange={e => setDisciplinaId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm">
                  {turmaSel?.disciplinas.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
                </select>
              </label>
              {turmaSel && turmaSel.batem < Math.max(...Object.values(dados.unidades).map(l => l?.length ?? 0)) * 0.8 && (
                <p className="text-xs text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5"><AlertTriangle size={13} /> Poucos nomes batem: confira se é a turma certa.</p>
              )}
              {turmaSel && turmaSel.disciplinas[0] && turmaSel.disciplinas[0].semelhanca < 0.3 && (
                <p className="text-xs text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5"><AlertTriangle size={13} /> Confira a disciplina: o nome não se parece com o componente do SIGEduc.</p>
              )}
            </div>
          </section>
        )}

        {carregando && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Carregando…</p>}

        {comparacao && axis && (
          <>
            {axis.encerrada && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">Esta turma está encerrada no Áxis: as notas não podem ser alteradas.</p>}
            {mudancas && (mudancas.entrar.length > 0 || mudancas.sair.length > 0 || mudancas.duvidas.length > 0 || mudancas.naoEncontrados.length > 0) && !axis.encerrada && (
              <section className="bg-white rounded-2xl border border-indigo-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-indigo-100 bg-indigo-50/60 flex items-center gap-2">
                  <ArrowRightLeft size={18} className="text-indigo-600" />
                  <h2 className="font-semibold text-slate-900">Mudanças de turma</h2>
                  <span className="text-xs text-slate-500">O SIGEduc é a referência: a turma do Áxis fica igual à lista do SIGEduc.</span>
                </div>
                <div className="p-5 space-y-4 text-sm">
                  {mudancas.suspeita && (
                    <div role="alert" className="rounded-xl border-2 border-rose-400 bg-rose-50 p-3 text-rose-900">
                      <p className="flex items-start gap-1.5 font-semibold"><AlertTriangle size={16} className="shrink-0 mt-0.5" /> Atenção: confira a turma no SIGEduc</p>
                      <p className="mt-1">{mudancas.suspeita}</p>
                      {mudancas.podeConfirmarSuspeita ? (
                        <label className="mt-2 flex items-start gap-2 font-medium">
                          <input type="checkbox" className="rounded mt-0.5" checked={conferiLista} onChange={e => setConferiLista(e.target.checked)} />
                          Conferi no SIGEduc: esta é a lista certa da {axis.turma}. Aplicar mesmo assim.
                        </label>
                      ) : (
                        <p className="mt-2 font-medium">As mudanças de turma e o salvamento das notas estão bloqueados. Abra no SIGEduc a página da {axis.turma} ou fale com a Direção.</p>
                      )}
                    </div>
                  )}
                  {mudancas.naoEncontrados.length > 0 && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3">
                      <p className="flex items-center gap-1.5 font-medium text-rose-800"><UserPlus size={15} /> Estão no SIGEduc, mas o Áxis não reconheceu ({mudancas.naoEncontrados.length})</p>
                      <p className="text-xs text-slate-600 mt-1">Pode ser estudante novo, ou alguém que aparece com outro nome (nome social, nome trocado). Informe a matrícula — ela está na <b>lista de assinatura</b> que o SIGEduc gera.</p>
                      <ul className="mt-2 space-y-1.5">
                        {mudancas.naoEncontrados.map(n => (
                          <li key={n} className="flex items-center justify-between gap-3">
                            <span className="text-slate-800">{n}</span>
                            <button onClick={() => setIdentificar({ nome: n, matricula: '' })} className="shrink-0 px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-rose-800 text-xs hover:bg-rose-50">Informar matrícula</button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {mudancas.entrar.length > 0 && (
                    <div>
                      <p className="flex items-center gap-1.5 font-medium text-emerald-800"><LogIn size={15} /> Vêm para {axis.turma} ({mudancas.entrar.length})</p>
                      <ul className="mt-1 space-y-1">
                        {mudancas.entrar.map(e => (
                          <li key={e.matricula} className="text-slate-700">{e.nome} <span className="text-slate-500">— hoje em {e.turmaAtual}{e.notasQueVem ? `, traz ${e.notasQueVem} nota(s)` : ''}</span></li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {mudancas.sair.length > 0 && (
                    <div>
                      <p className="flex items-center gap-1.5 font-medium text-orange-800"><LogOut size={15} /> Saem para Transferidos / Evasão ({mudancas.sair.length})</p>
                      {mudancas.naoEncontrados.length > 0 && (
                        <p className="mt-1 text-xs text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5"><AlertTriangle size={13} className="shrink-0 mt-0.5" /> Antes de aplicar, confira se algum destes é um dos nomes que o Áxis não reconheceu (nome social ou nome trocado). Se for, use <b>Informar matrícula</b> acima, ou desmarque aqui.</p>
                      )}
                      <ul className="mt-1 space-y-1">
                        {mudancas.sair.map(e => (
                          <li key={e.matricula}>
                            <label className="flex items-start gap-2 text-slate-700">
                              <input type="checkbox" className="rounded mt-0.5" checked={sairMarcados.has(e.matricula)}
                                onChange={ev => setSairMarcados(s => { const n = new Set(s); if (ev.target.checked) n.add(e.matricula); else n.delete(e.matricula); return n })} />
                              <span>{e.nome} <span className="text-slate-500">— não está na lista do SIGEduc; as notas ficam guardadas</span></span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {mudancas.duvidas.length > 0 && (
                    <p className="text-rose-700 flex items-start gap-1.5"><AlertTriangle size={15} className="shrink-0 mt-0.5" /> Nome repetido na escola, confira à mão: {mudancas.duvidas.join(', ')}</p>
                  )}
                  <p className="text-xs text-slate-500">Notas que o aluno já tem na turma nova são mantidas. Notas de turmas encerradas (semestre anterior) ficam lá como histórico.</p>
                  {(mudancas.entrar.length > 0 || sairMarcados.size > 0) && (!mudancas.suspeita || conferiLista) && (
                    confirmMud ? (
                      <div className="flex items-center gap-2">
                        <span className="text-slate-700">Confirma as mudanças de turma?</span>
                        <button onClick={() => setConfirmMud(false)} className="px-4 py-2 rounded-xl border border-slate-300">Cancelar</button>
                        <button onClick={aplicarMudancas} disabled={aplicandoMud} className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-medium flex items-center gap-2 disabled:opacity-60">
                          {aplicandoMud ? <Loader2 size={16} className="animate-spin" /> : <ArrowRightLeft size={16} />} Sim, aplicar
                        </button>
                      </div>
                    ) : (
                      <button onClick={() => setConfirmMud(true)} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-medium flex items-center gap-2">
                        <ArrowRightLeft size={16} /> Aplicar mudanças de turma
                      </button>
                    )
                  )}
                </div>
              </section>
            )}

            {grandes.length > 0 && !axis.encerrada && (
              <section className="bg-white rounded-2xl border border-rose-200 border-l-4 border-l-rose-500 p-4 text-sm space-y-1">
                <p className="flex items-center gap-2 text-rose-800"><AlertTriangle size={16} /> {grandes.length} nota{grandes.length > 1 ? 's' : ''} com diferença grande ({DIFERENCA_GRANDE} pontos ou mais) entre o Áxis e o SIGEduc</p>
                <p className="text-slate-600">Se você <b>não</b> alterou essas notas no SIGEduc, elas podem ter sido mudadas por outra pessoa. Analise cada uma: por padrão a nota do Áxis fica; você pode escolher a do SIGEduc ou digitar a nota verdadeira. Se a nota foi mudada por outra pessoa, marque também <b>“Nota alterada no SIGEduc”</b> — o alerta aparece no Conselho de Classe.</p>
              </section>
            )}

            {comparacao.ignoradas.length > 0 && (
              <p className="text-sm text-slate-600 bg-white border border-slate-200 rounded-xl px-4 py-3">A {comparacao.ignoradas.map(u => `${u}ª`).join(' e ')} unidade do SIGEduc não existe nesta turma do Áxis (turma semestral) e foi ignorada.</p>
            )}

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={mostrarTodas} onChange={e => setMostrarTodas(e.target.checked)} className="rounded" /> Mostrar também as notas iguais e vazias
              </label>
              <button onClick={() => carregarNotas(disciplinaId)} className="text-sm text-slate-600 flex items-center gap-1.5 hover:text-slate-900"><RefreshCw size={14} /> Recarregar notas do Áxis</button>
            </div>

            {comparacao.unidadesAxis.map(u => {
              const r = resumo(u)
              const ls = comparacao.linhas.filter(l => l.unidade === u && (mostrarTodas || l.tipo === 'nova' || l.tipo === 'alterar' || l.tipo === 'nao_achado' || l.tipo === 'ambiguo'))
              return (
                <section key={u} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-semibold text-slate-900">{u}ª unidade</h2>
                    <p className="text-xs text-slate-500">
                      {r.total ? <>{r.igual} iguais · <b className="text-indigo-700">{r.nova} novas</b> · <b className="text-orange-700">{r.alterar} diferentes</b> · {r.vazia} vazias no SIGEduc{r.nao ? <> · <b className="text-rose-700">{r.nao} para conferir à mão</b></> : null}</> : 'Sem dados desta unidade na página do SIGEduc'}
                    </p>
                  </div>
                  {ls.length > 0 ? (
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                        <tr><th className="w-10" /><th className="text-left px-3 py-2">Estudante</th><th className="px-3 py-2 w-24">Áxis</th><th className="px-3 py-2 w-24">SIGEduc</th><th className="text-left px-3 py-2 w-64">Situação</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {ls.map(l => {
                          const pode = (l.tipo === 'nova' || l.tipo === 'alterar') && !l.grande && !axis.encerrada
                          return (
                            <tr key={l.chave} className={l.grande ? 'bg-rose-50/60' : l.tipo === 'alterar' ? 'bg-orange-50/40' : ''}>
                              <td className="text-center">{pode && <input type="checkbox" checked={marcadas.has(l.chave)} aria-label={`Aplicar nota de ${l.nome}`}
                                onChange={e => setMarcadas(s => { const n = new Set(s); if (e.target.checked) n.add(l.chave); else n.delete(l.chave); return n })} className="rounded" />}</td>
                              <td className="px-3 py-2 text-slate-800">{l.nome}{l.inf && <span className="ml-2 text-[10px] font-bold text-orange-600">INF</span>}</td>
                              <td className="px-3 py-2 text-center tabular-nums text-slate-600">{l.tipo === 'nao_achado' || l.tipo === 'ambiguo' ? '' : fmt(l.axis)}</td>
                              <td className="px-3 py-2 text-center tabular-nums font-semibold text-slate-900">{fmt(l.sigeduc)}</td>
                              <td className="px-3 py-2 text-xs">
                                {l.tipo === 'igual' && <span className="text-slate-500">igual</span>}
                                {l.tipo === 'vazia' && <span className="text-slate-400">vazia no SIGEduc (não mexe)</span>}
                                {l.tipo === 'nova' && <span className="text-indigo-700 font-medium">nota nova</span>}
                                {l.tipo === 'alterar' && !l.grande && <span className="text-orange-700 font-medium">vai alterar {fmt(l.axis)} → {fmt(l.sigeduc)}</span>}
                                {l.grande && (() => {
                                  const e = escolha[l.chave] ?? { modo: 'axis' as const }
                                  const definir = (n: typeof e) => setEscolha(x => ({ ...x, [l.chave]: n }))
                                  const invalido = e.modo === 'manual' && (e.texto ?? '').trim() !== '' && numeroDigitado(e.texto) === null
                                  return (
                                    <div className="space-y-1.5">
                                      <span className="text-rose-700 font-medium flex items-center gap-1"><AlertTriangle size={12} /> diferença grande: Áxis {fmt(l.axis)} × SIGEduc {fmt(l.sigeduc)}</span>
                                      {!axis.encerrada && (
                                        <div className="space-y-0.5 text-slate-700" role="radiogroup" aria-label={`Qual nota fica para ${l.nome}`}>
                                          <label className="flex items-center gap-1.5"><input type="radio" checked={e.modo === 'axis'} onChange={() => definir({ modo: 'axis' })} /> manter a do Áxis ({fmt(l.axis)})</label>
                                          <label className="flex items-center gap-1.5"><input type="radio" checked={e.modo === 'sigeduc'} onChange={() => definir({ modo: 'sigeduc' })} /> usar a do SIGEduc ({fmt(l.sigeduc)})</label>
                                          <label className="flex items-center gap-1.5"><input type="radio" checked={e.modo === 'manual'} onChange={() => definir({ modo: 'manual', texto: e.texto ?? '' })} /> nota verdadeira:
                                            <input inputMode="decimal" value={e.texto ?? ''} onFocus={() => e.modo !== 'manual' && definir({ modo: 'manual', texto: e.texto ?? '' })}
                                              onChange={ev => definir({ modo: 'manual', texto: ev.target.value })} placeholder="0 a 10"
                                              aria-label={`Nota verdadeira de ${l.nome}`}
                                              className={`w-16 px-1.5 py-0.5 rounded border text-center ${invalido ? 'border-rose-400' : 'border-slate-300'}`} />
                                          </label>
                                        </div>
                                      )}
                                      {alertas.has(`${l.matricula}|${l.unidade}`)
                                        ? <span className="inline-flex flex-wrap items-center gap-1 text-emerald-700"><CheckCircle2 size={12} /> marcada como Nota alterada no SIGEduc (vai para o Conselho)
                                            {!axis.encerrada && <button onClick={() => desmarcarAlterada(l)} disabled={marcando === l.chave} className="text-slate-500 underline underline-offset-2 hover:text-slate-800 disabled:opacity-50">{marcando === l.chave ? 'desfazendo…' : 'desfazer'}</button>}
                                          </span>
                                        : !axis.encerrada && <button onClick={() => marcarAlterada(l)} disabled={marcando === l.chave}
                                            className="px-2 py-1 rounded-lg border border-rose-300 bg-white text-rose-800 hover:bg-rose-50 disabled:opacity-50">
                                            {marcando === l.chave ? 'Marcando…' : 'Marcar: Nota alterada no SIGEduc'}
                                          </button>}
                                    </div>
                                  )
                                })()}
                                {l.tipo === 'nao_achado' && <span className="text-rose-700 font-medium">não encontrado nesta turma do Áxis{mudancas?.naoEncontrados.includes(l.nome) ? ' — informe a matrícula acima' : ''}</span>}
                                {l.tipo === 'ambiguo' && <span className="text-rose-700 font-medium">nome repetido ou parecido: confira à mão (não será aplicado)</span>}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  ) : r.total ? <p className="px-5 py-4 text-sm text-emerald-700 flex items-center gap-2"><CheckCircle2 size={16} /> Tudo igual ao Áxis nesta unidade.</p> : null}
                </section>
              )
            })}

            <section className="bg-white rounded-2xl border border-indigo-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-indigo-100 bg-indigo-50/60 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900 flex items-center gap-2"><BookOpen size={17} className="text-indigo-600" /> Recuperação <span className="text-xs font-normal text-slate-500">(&ldquo;Rec. Final&rdquo; do SIGEduc)</span></h2>
                {dados?.recuperacao && linhasRec.length > 0 && (
                  <p className="text-xs text-slate-500">
                    {linhasRec.filter(l => l.tipo === 'igual').length} iguais · <b className="text-indigo-700">{linhasRec.filter(l => l.tipo === 'nova').length} novas</b> · <b className="text-orange-700">{linhasRec.filter(l => l.tipo === 'alterar').length} diferentes</b>
                    {linhasRec.some(l => l.tipo === 'nao_aplica') && <> · {linhasRec.filter(l => l.tipo === 'nao_aplica').length} não se aplicam</>}
                  </p>
                )}
              </div>
              {!dados?.recuperacao ? (
                <p className="px-5 py-4 text-sm text-amber-800 bg-amber-50 flex items-start gap-2">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                  <span>O seu botão &ldquo;Enviar ao Áxis&rdquo; é da versão antiga e não lê a recuperação. <Link href="/dashboard/notas/importar-sigeduc/instalar" className="underline font-medium">Instale o botão de novo</Link> (arraste para a barra de favoritos, no lugar do antigo) e clique nele outra vez no SIGEduc. É a última vez: o botão novo se atualiza sozinho.</span>
                </p>
              ) : !linhasRec.length ? (
                <p className="px-5 py-4 text-sm text-slate-500">Nenhuma nota de recuperação preenchida na página do SIGEduc.</p>
              ) : (() => {
                const visiveis = linhasRec.filter(l => mostrarTodas || l.tipo !== 'igual')
                return visiveis.length ? (
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                      <tr><th className="w-10" /><th className="text-left px-3 py-2">Estudante</th><th className="px-3 py-2 w-24">Áxis</th><th className="px-3 py-2 w-24">SIGEduc</th><th className="text-left px-3 py-2 w-64">Situação</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visiveis.map(l => {
                        const pode = (l.tipo === 'nova' || l.tipo === 'alterar') && !axis.encerrada
                        return (
                          <tr key={l.chave} className={l.tipo === 'alterar' ? 'bg-orange-50/40' : l.tipo === 'nao_aplica' ? 'bg-slate-50/60' : ''}>
                            <td className="text-center">{pode && <input type="checkbox" checked={marcadasRec.has(l.chave)} aria-label={`Aplicar recuperação de ${l.nome}`}
                              onChange={e => setMarcadasRec(s => { const n = new Set(s); if (e.target.checked) n.add(l.chave); else n.delete(l.chave); return n })} className="rounded" />}</td>
                            <td className="px-3 py-2 text-slate-800">{l.nome}</td>
                            <td className="px-3 py-2 text-center tabular-nums text-slate-600">{l.matricula ? fmt(l.axis) : ''}</td>
                            <td className="px-3 py-2 text-center tabular-nums font-semibold text-slate-900">{fmt(l.sigeduc)}</td>
                            <td className="px-3 py-2 text-xs">
                              {l.tipo === 'igual' && <span className="text-slate-500">igual</span>}
                              {l.tipo === 'nova' && <span className="text-indigo-700 font-medium">{l.valor === -1 ? 'vai salvar: Não realizou' : `nota nova${l.sigeduc >= NOTA_MINIMA ? ' (aprova na recuperação)' : ''}`}</span>}
                              {l.tipo === 'alterar' && <span className="text-orange-700 font-medium">vai alterar {fmt(l.axis)} → {l.valor === -1 ? 'Não realizou' : fmt(l.valor)}</span>}
                              {l.tipo === 'igual' && l.valor === -1 && <span className="text-slate-500"> (Não realizou)</span>}
                              {l.sigeduc === 0 && l.matricula && l.tipo !== 'nao_aplica' && !axis.encerrada && (
                                <div className="mt-1.5 space-y-0.5 text-slate-700" role="radiogroup" aria-label={`Recuperação 0,0 de ${l.nome}`}>
                                  <p className="text-amber-800">0,0 no SIGEduc: o estudante pode não ter vindo.</p>
                                  <label className="flex items-center gap-1.5"><input type="radio" checked={!zeroDeVerdade.has(l.chave)}
                                    onChange={() => setZeroDeVerdade(z => { const n = new Set(z); n.delete(l.chave); return n })} /> marcar <b>Não realizou</b> (sugerido)</label>
                                  <label className="flex items-center gap-1.5"><input type="radio" checked={zeroDeVerdade.has(l.chave)}
                                    onChange={() => setZeroDeVerdade(z => new Set(z).add(l.chave))} /> fez a prova e tirou 0,0</label>
                                </div>
                              )}
                              {l.tipo === 'nao_aplica' && <span className="text-slate-500">não será salva: {l.motivo}</span>}
                              {l.tipo === 'nao_achado' && <span className="text-rose-700 font-medium">não encontrado nesta turma do Áxis</span>}
                              {l.tipo === 'ambiguo' && <span className="text-rose-700 font-medium">nome repetido ou parecido: confira à mão (não será aplicado)</span>}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                ) : <p className="px-5 py-4 text-sm text-emerald-700 flex items-center gap-2"><CheckCircle2 size={16} /> Recuperação igual ao Áxis.</p>
              })()}
              {dados?.recuperacao && linhasRec.length > 0 && (
                <p className="px-5 py-2.5 border-t border-slate-100 text-xs text-slate-500">
                  Recuperação 5 ou mais aprova (Aprovado na Recuperação). Abaixo de 5, a decisão fica com o Conselho. As notas das unidades marcadas acima são salvas antes.
                </p>
              )}
            </section>

            {comparacao.foraDoSigeduc.length > 0 && (
              <p className="text-sm text-slate-600 bg-white border border-slate-200 rounded-xl px-4 py-3">
                <b>No Áxis, mas não na página do SIGEduc:</b> {comparacao.foraDoSigeduc.map(a => a.nome).join(', ')}. Essas notas não são alteradas.
              </p>
            )}

            {!axis.encerrada && (
              <div className="sticky bottom-4 bg-white border border-slate-200 shadow-lg rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">{qtdMarcadas ? <><b>{qtdMarcadas}</b> nota{qtdMarcadas > 1 ? 's' : ''} marcada{qtdMarcadas > 1 ? 's' : ''} para salvar em <b>{axis.disciplina}</b> ({axis.turma}).</> : 'Nenhuma diferença para salvar.'}</p>
                {confirmando ? (
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-slate-700">Confirma?</span>
                    <button onClick={() => setConfirmando(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancelar</button>
                    <button onClick={aplicar} disabled={salvando} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium flex items-center gap-2 disabled:opacity-60">
                      {salvando ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Sim, salvar
                    </button>
                  </div>
                ) : (
                  <button onClick={() => setConfirmando(true)} disabled={!qtdMarcadas || (!!mudancas?.suspeita && !conferiLista)}
                    title={mudancas?.suspeita && !conferiLista ? 'A lista parece ser de outra turma: confira no SIGEduc' : undefined} className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium flex items-center gap-2 disabled:opacity-40">
                    <Save size={16} /> Salvar no Áxis
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {identificar && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" onClick={() => !identificar.ocupado && setIdentificar(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="titulo-identificar" className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="titulo-identificar" className="text-lg text-slate-900">Estudante não reconhecido</h2>
                <p className="text-sm text-slate-500">Está na lista do SIGEduc, mas o Áxis não achou pelo nome.</p>
              </div>
              {!identificar.ocupado && <button onClick={() => setIdentificar(null)} aria-label="Fechar" className="text-slate-400 hover:text-slate-700"><X size={20} /></button>}
            </div>
            <div className="text-sm">
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Nome no SIGEduc</p>
              <p className="text-slate-900">{identificar.nome}</p>
            </div>

            {!identificar.resultado ? (
              <form onSubmit={e => { e.preventDefault(); conferirMatricula() }} className="space-y-3">
                <label className="block text-sm">
                  <span className="text-[11px] uppercase tracking-wider text-slate-500">Matrícula</span>
                  <input autoFocus inputMode="numeric" value={identificar.matricula} onChange={e => setIdentificar({ ...identificar, matricula: e.target.value, erro: undefined })}
                    placeholder="Só os números" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base tabular-nums outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200" />
                </label>
                <p className="text-xs text-slate-500">A matrícula aparece na <b>lista de assinatura</b> da turma, que você gera no SIGEduc.</p>
                {identificar.erro && <p className="text-sm text-rose-700">{identificar.erro}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setIdentificar(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancelar</button>
                  <button type="submit" disabled={identificar.ocupado || identificar.matricula.trim().length < 4} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm flex items-center gap-2 disabled:opacity-40">
                    {identificar.ocupado && <Loader2 size={15} className="animate-spin" />} Continuar
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3 text-sm">
                {identificar.resultado.tipo === 'novo' ? (
                  <p className="text-slate-700 bg-slate-50 rounded-xl p-3">A matrícula <b>{identificar.resultado.matricula}</b> ainda não existe no Áxis. O estudante será <b>cadastrado</b> em {axis?.turma} com o nome <b>{identificar.nome}</b>.</p>
                ) : (
                  <div className="text-slate-700 bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1.5">
                    <p>A matrícula <b>{identificar.resultado.matricula}</b> é de (no Áxis):</p>
                    <p className="text-base text-slate-900">{identificar.resultado.nome}</p>
                    <p className="text-slate-600">{identificar.resultado.nestaTurma ? `Já está em ${axis?.turma}.` : `Hoje em ${identificar.resultado.turma} — virá para ${axis?.turma}${identificar.resultado.notasQueVem ? ` com ${identificar.resultado.notasQueVem} nota(s)` : ''}.`}</p>
                    {(() => {
                      const r = identificar.resultado
                      const mesmoNome = r.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()
                        === identificar.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()
                      if (mesmoNome) return null
                      const usar = identificar.usarNomeSigeduc ?? true
                      return (
                        <fieldset className="pt-2 space-y-1.5">
                          <legend className="text-xs text-slate-600 mb-1">Os nomes são diferentes. Qual nome o Áxis deve mostrar?</legend>
                          <label className="flex items-start gap-2 cursor-pointer">
                            <input type="radio" name="qualNome" className="mt-0.5" checked={usar} onChange={() => setIdentificar({ ...identificar, usarNomeSigeduc: true })} />
                            <span><b>{identificar.nome}</b> <span className="text-slate-500">— o estudante mudou de nome (usar o do SIGEduc)</span></span>
                          </label>
                          <label className="flex items-start gap-2 cursor-pointer">
                            <input type="radio" name="qualNome" className="mt-0.5" checked={!usar} onChange={() => setIdentificar({ ...identificar, usarNomeSigeduc: false })} />
                            <span><b>{r.nome}</b> <span className="text-slate-500">— manter o do Áxis (ex.: nome social)</span></span>
                          </label>
                          <p className="text-xs text-slate-500 pt-1">O outro nome fica guardado só para reconhecer o estudante nas próximas importações — não aparece no sistema.</p>
                        </fieldset>
                      )
                    })()}
                  </div>
                )}
                {identificar.erro && <p className="text-rose-700">{identificar.erro}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" disabled={identificar.ocupado} onClick={() => setIdentificar({ nome: identificar.nome, matricula: identificar.matricula })} className="px-4 py-2 rounded-xl border border-slate-300">Corrigir matrícula</button>
                  <button type="button" disabled={identificar.ocupado} onClick={confirmarIdentificacao} className="px-4 py-2 rounded-xl bg-slate-900 text-white flex items-center gap-2 disabled:opacity-40">
                    {identificar.ocupado && <Loader2 size={15} className="animate-spin" />}
                    {identificar.resultado.tipo === 'novo' ? 'Cadastrar estudante' : 'Sim, é a mesma pessoa'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
