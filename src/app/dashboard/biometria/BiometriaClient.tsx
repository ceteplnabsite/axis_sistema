"use client"
import { useEffect, useRef, useState } from "react"
import { Fingerprint, Plus, Wifi, WifiOff, KeyRound, Power, Trash2, X, Loader2, CheckCircle2, AlertTriangle, Copy, Search } from "lucide-react"
import {
  ativarLeitor, cancelarPedido, criarLeitor, estudantesDaTurma, listarLeitores, novoTokenLeitor,
  pedirCadastro, removerDigital, statusPedido,
} from "./actions"

type Leitor = { id: string; nome: string; ativo: boolean; ultimoContato: string | null }
type Turma = { id: string; nome: string; turno: string | null }
type Est = { matricula: string; nome: string; idade: number | null; digitais: { id: string; dedo: string; cadastradoEm: string }[] }

const DEDOS: [string, string][] = [
  ['INDICADOR_DIREITO', 'Indicador direito'], ['POLEGAR_DIREITO', 'Polegar direito'], ['MEDIO_DIREITO', 'Médio direito'],
  ['INDICADOR_ESQUERDO', 'Indicador esquerdo'], ['POLEGAR_ESQUERDO', 'Polegar esquerdo'], ['MEDIO_ESQUERDO', 'Médio esquerdo'],
]
const DEDO_PADRAO = 'INDICADOR_DIREITO'
const nomeDedo = (d: string) => DEDOS.find(x => x[0] === d)?.[1] ?? d
const online = (l: Leitor) => !!l.ultimoContato && Date.now() - new Date(l.ultimoContato).getTime() < 30_000

export default function BiometriaClient({ leitoresIniciais, turmas }: { leitoresIniciais: Leitor[]; turmas: Turma[] }) {
  const [leitores, setLeitores] = useState(leitoresIniciais)
  const [leitorId, setLeitorId] = useState(leitoresIniciais.find(l => l.ativo)?.id ?? '')
  const [turmaId, setTurmaId] = useState('')
  const [ests, setEsts] = useState<Est[]>([])
  const [carregando, setCarregando] = useState(false)
  const [filtro, setFiltro] = useState('')
  const [tokenMostrado, setTokenMostrado] = useState<{ nome: string; token: string } | null>(null)
  const [novoNome, setNovoNome] = useState('')
  const [alvo, setAlvo] = useState<Est | null>(null)
  const [erro, setErro] = useState('')

  // atualiza o "online" dos leitores
  useEffect(() => {
    const t = setInterval(async () => setLeitores(await listarLeitores()), 10_000)
    return () => clearInterval(t)
  }, [])

  async function carregarTurma(id: string) {
    setTurmaId(id); setEsts([]); if (!id) return
    setCarregando(true)
    try { setEsts(await estudantesDaTurma(id)) } finally { setCarregando(false) }
  }

  async function onCriarLeitor() {
    setErro('')
    const r = await criarLeitor(novoNome)
    if ('erro' in r) { setErro(r.erro!); return }
    setTokenMostrado({ nome: novoNome.trim(), token: r.token })
    setNovoNome('')
    const ls = await listarLeitores(); setLeitores(ls); if (!leitorId) setLeitorId(r.id)
  }

  const leitor = leitores.find(l => l.id === leitorId)
  const visiveis = ests.filter(e => e.nome.toLowerCase().includes(filtro.toLowerCase()) || e.matricula.includes(filtro))
  const comDigital = ests.filter(e => e.digitais.length).length

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <div className="p-3 rounded-2xl bg-indigo-50 text-indigo-600"><Fingerprint size={28} /></div>
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">Biometria</h1>
          <p className="text-slate-500">Cadastro de digitais para as listas de assinatura. Só a Direção acessa.</p>
        </div>
      </div>

      {/* LEITORES */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5">
        <h2 className="font-semibold text-slate-700 mb-3">Leitores</h2>
        <div className="space-y-2">
          {leitores.length === 0 && <p className="text-sm text-slate-500">Nenhum leitor ainda. Crie um e grave o código de acesso no ESP32.</p>}
          {leitores.map(l => (
            <div key={l.id} className="flex flex-wrap items-center gap-3 border border-slate-100 rounded-xl px-4 py-2.5">
              {online(l) ? <Wifi size={18} className="text-emerald-600" /> : <WifiOff size={18} className="text-slate-400" />}
              <span className="font-medium text-slate-700">{l.nome}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${!l.ativo ? 'bg-slate-100 text-slate-500' : online(l) ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                {!l.ativo ? 'desativado' : online(l) ? 'conectado' : l.ultimoContato ? `visto ${new Date(l.ultimoContato).toLocaleString('pt-BR')}` : 'nunca conectou'}
              </span>
              <div className="ml-auto flex gap-2">
                <button onClick={async () => { if (!confirm(`Gerar novo código para "${l.nome}"? O código antigo para de funcionar.`)) return; const r = await novoTokenLeitor(l.id); setTokenMostrado({ nome: l.nome, token: r.token }) }}
                  className="text-xs inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"><KeyRound size={14} />Novo código</button>
                <button onClick={async () => { await ativarLeitor(l.id, !l.ativo); setLeitores(await listarLeitores()) }}
                  className="text-xs inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"><Power size={14} />{l.ativo ? 'Desativar' : 'Ativar'}</button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex gap-2 mt-3">
          <input value={novoNome} onChange={e => setNovoNome(e.target.value)} placeholder="Nome do leitor (ex.: Leitor da Direção)"
            className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          <button onClick={onCriarLeitor} className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm hover:bg-indigo-700"><Plus size={16} />Criar leitor</button>
        </div>
        {erro && <p className="text-sm text-rose-600 mt-2">{erro}</p>}
      </section>

      {/* CADASTRO */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5">
        <h2 className="font-semibold text-slate-700 mb-3">Cadastrar digitais dos estudantes</h2>
        <div className="grid md:grid-cols-3 gap-3">
          <label className="text-sm text-slate-500">Leitor
            <select value={leitorId} onChange={e => setLeitorId(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800">
              <option value="">Escolha…</option>
              {leitores.filter(l => l.ativo).map(l => <option key={l.id} value={l.id}>{l.nome}{online(l) ? ' (conectado)' : ''}</option>)}
            </select>
          </label>
          <label className="text-sm text-slate-500">Turma
            <select value={turmaId} onChange={e => carregarTurma(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800">
              <option value="">Escolha…</option>
              {turmas.map(t => <option key={t.id} value={t.id}>{t.nome}{t.turno ? ` · ${t.turno}` : ''}</option>)}
            </select>
          </label>
          <label className="text-sm text-slate-500">Buscar
            <div className="mt-1 flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200">
              <Search size={16} className="text-slate-400" />
              <input value={filtro} onChange={e => setFiltro(e.target.value)} placeholder="Nome ou matrícula" className="flex-1 outline-none text-slate-800" />
            </div>
          </label>
        </div>

        {turmaId && (
          <p className="text-sm text-slate-500 mt-4">{carregando ? 'Carregando…' : `${comDigital} de ${ests.length} estudantes com digital cadastrada`}</p>
        )}
        {visiveis.length > 0 && (
          <table className="w-full mt-2 text-sm">
            <thead><tr className="text-left text-slate-400 border-b border-slate-100">
              <th className="py-2 font-medium">Estudante</th><th className="font-medium">Digitais</th><th className="w-40"></th>
            </tr></thead>
            <tbody>
              {visiveis.map(e => (
                <tr key={e.matricula} className="border-b border-slate-50">
                  <td className="py-2.5"><div className="text-slate-800">{e.nome}</div><div className="text-xs text-slate-400">{e.matricula}{e.idade !== null ? ` · ${e.idade} anos` : ''}</div></td>
                  <td>
                    {e.digitais.length === 0 ? <span className="text-slate-400">nenhuma</span> : e.digitais.map(d => (
                      <span key={d.id} className="inline-flex items-center gap-1 mr-1 mb-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs">
                        <Fingerprint size={12} />{nomeDedo(d.dedo)}
                        <button title="Remover esta digital" onClick={async () => {
                          if (!confirm(`Remover a digital (${nomeDedo(d.dedo)}) de ${e.nome}? Ela será apagada do sistema.`)) return
                          await removerDigital(d.id); carregarTurma(turmaId)
                        }}><Trash2 size={12} className="text-emerald-700/60 hover:text-rose-600" /></button>
                      </span>
                    ))}
                  </td>
                  <td className="text-right">
                    <button disabled={!leitor} onClick={() => setAlvo(e)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs disabled:opacity-40 hover:bg-indigo-700">
                      <Fingerprint size={14} />{e.digitais.length ? 'Refazer' : 'Cadastrar'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {turmaId && !leitor && <p className="text-sm text-amber-700 mt-3">Escolha um leitor para cadastrar.</p>}
      </section>

      {tokenMostrado && <ModalToken {...tokenMostrado} onClose={() => setTokenMostrado(null)} />}
      {alvo && leitor && <ModalCadastro est={alvo} leitor={leitor} onClose={(mudou) => { setAlvo(null); if (mudou) carregarTurma(turmaId) }} />}
    </div>
  )
}

function ModalToken({ nome, token, onClose }: { nome: string; token: string; onClose: () => void }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
        <h3 className="text-lg font-semibold text-slate-800">Código de acesso: {nome}</h3>
        <p className="text-sm text-slate-600">Grave este código no ESP32 (no arquivo <b>segredos.h</b>, em <code>AXIS_TOKEN</code>). <b>Ele aparece só agora</b>; se perder, gere um novo.</p>
        <div className="flex gap-2">
          <code className="flex-1 break-all text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">{token}</code>
          <button onClick={() => { navigator.clipboard.writeText(token); setCopiado(true) }} className="px-3 rounded-xl border border-slate-200 hover:bg-slate-50"><Copy size={16} /></button>
        </div>
        {copiado && <p className="text-xs text-emerald-600">Copiado.</p>}
        <button onClick={onClose} className="w-full py-2 rounded-xl bg-slate-800 text-white">Já guardei, fechar</button>
      </div>
    </div>
  )
}

function ModalCadastro({ est, leitor, onClose }: { est: Est; leitor: Leitor; onClose: (mudou: boolean) => void }) {
  // Padrão: indicador direito (ou o dedo que a pessoa já tem, ao refazer). Outro dedo só depois de uma falha.
  const [dedo, setDedo] = useState(est.digitais[0]?.dedo ?? DEDO_PADRAO)
  const [outroDedo, setOutroDedo] = useState(false)
  const menor = est.idade === null || est.idade < 18
  const [autorizacao, setAutorizacao] = useState(menor ? 'RESPONSAVEL' : 'PROPRIA')
  const [termo, setTermo] = useState(false)
  const [pedido, setPedido] = useState<string | null>(null)
  const [st, setSt] = useState<{ status: string; mensagem: string | null } | null>(null)
  const [erro, setErro] = useState('')
  const [etapa, setEtapa] = useState(0) // última etapa alcançada (fica guardada para mostrar onde deu erro)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  async function iniciar() {
    setErro('')
    const r = await pedirCadastro({ leitorId: leitor.id, estudanteId: est.matricula, dedo, autorizacao })
    if ('erro' in r) { setErro(r.erro!); return }
    setPedido(r.id); setSt({ status: 'PENDENTE', mensagem: null })
    timer.current = setInterval(async () => {
      const s = await statusPedido(r.id)
      setSt(s)
      const e = etapaDaMensagem(s.status, s.mensagem)
      if (e !== null) setEtapa(e)
      if (!['PENDENTE', 'EM_ANDAMENTO'].includes(s.status) && timer.current) clearInterval(timer.current)
    }, 1500)
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
        <div className="flex items-start justify-between">
          <div><h3 className="text-lg font-semibold text-slate-800">Cadastrar digital</h3><p className="text-sm text-slate-500">{est.nome} · {est.matricula}</p></div>
          {!pedido && <button onClick={() => onClose(false)}><X size={20} className="text-slate-400" /></button>}
        </div>

        {!pedido && (<>
          {outroDedo ? (<>
            <label className="block text-sm text-slate-500">Dedo
              <select value={dedo} onChange={e => setDedo(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800">
                {DEDOS.map(([d, n]) => <option key={d} value={d}>{n}{est.digitais.some(x => x.dedo === d) ? ' (substituir)' : ''}</option>)}
              </select>
            </label>
            <p className="text-xs text-slate-500">Use outro dedo só quando o {nomeDedo(DEDO_PADRAO).toLowerCase()} não lê (machucado, cicatriz, pele muito gasta).</p>
          </>) : (
            <p className="text-sm text-slate-600 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
              Dedo: <b>{nomeDedo(dedo)}</b>{est.digitais.some(x => x.dedo === dedo) ? ' (substitui a digital atual)' : ' (padrão)'}
            </p>
          )}
          <label className="block text-sm text-slate-500">Autorização
            <select value={autorizacao} onChange={e => setAutorizacao(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800">
              <option value="RESPONSAVEL">Termo assinado pelo responsável</option>
              <option value="PROPRIA" disabled={menor && est.idade !== null}>Termo assinado pelo próprio estudante (maior de idade)</option>
            </select>
          </label>
          {est.idade === null && <p className="text-xs text-amber-700">Sem data de nascimento no cadastro: se for menor de idade, o termo precisa ser do responsável.</p>}
          <label className="flex gap-2 items-start text-sm text-slate-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
            <input type="checkbox" checked={termo} onChange={e => setTermo(e.target.checked)} className="mt-1" />
            Confirmo que o termo de autorização para uso da digital foi assinado e está arquivado na escola.
          </label>
          {erro && <p className="text-sm text-rose-600">{erro}</p>}
          <button disabled={!termo} onClick={iniciar} className="w-full py-2.5 rounded-xl bg-indigo-600 text-white disabled:opacity-40">Enviar para o leitor “{leitor.nome}”</button>
        </>)}

        {pedido && st && (
          <PassoAPasso st={st} etapa={etapa} est={est} dedo={dedo} leitor={leitor}
            onCancelar={async () => { await cancelarPedido(pedido); setSt({ status: 'CANCELADO', mensagem: 'Cancelado pela Direção' }) }}
            onDeNovo={() => { setPedido(null); setSt(null); setEtapa(0) }}
            onOutroDedo={() => {
              setPedido(null); setSt(null); setEtapa(0); setOutroDedo(true)
              if (dedo === DEDO_PADRAO) setDedo('INDICADOR_ESQUERDO')
            }}
            onFechar={() => onClose(st.status === 'CONCLUIDO')} />
        )}
      </div>
    </div>
  )
}

// Etapas do cadastro. O leitor (ESP32) avisa cada uma com um texto; aqui ele vira um passo a passo.
// 0 aguardando o leitor · 1 primeira leitura · 2 retirar · 3 segunda leitura · 4 conferindo repetida · 5 enviando · 6 concluído
function etapaDaMensagem(status: string, msg: string | null): number | null {
  if (status === 'CONCLUIDO') return 6
  if (status === 'PENDENTE') return 0
  if (status !== 'EM_ANDAMENTO' || !msg) return status === 'EM_ANDAMENTO' ? 1 : null
  if (msg.includes('1a leitura')) return 1
  if (msg.startsWith('Retire')) return 2
  if (msg.includes('2a leitura')) return 3
  if (msg.startsWith('Conferindo')) return 4
  if (msg.startsWith('Enviando')) return 5
  return null
}

function dicaDoErro(msg: string | null): string {
  const m = (msg ?? '').toLowerCase()
  if (m.includes('tempo esgotado')) return 'O leitor espera 30 segundos por leitura. Deixe o estudante pronto ao lado do leitor antes de tentar de novo.'
  if (m.includes('imagem ruim')) return 'Limpe o dedo e o vidro do sensor. O dedo deve ficar reto, cobrindo o vidro, sem apertar demais.'
  if (m.includes('já está cadastrada')) return 'Confira se é a pessoa certa. Se a outra digital foi cadastrada por engano, remova-a na turma daquela pessoa e cadastre de novo.'
  if (m.includes('conferir') || m.includes('comparar') || m.includes('conferiu')) return 'Confira o Wi-Fi do leitor e tente de novo.'
  if (m.includes('nao bateram')) return 'As duas leituras precisam ser do mesmo dedo, na mesma posição.'
  if (m.includes('expir') || m.includes('não respondeu') || m.includes('nao respondeu')) return 'Confira se o leitor está ligado e com o Wi-Fi conectado.'
  return 'Tente de novo. Se repetir, reinicie o leitor.'
}

function PassoAPasso({ st, etapa, est, dedo, leitor, onCancelar, onDeNovo, onOutroDedo, onFechar }: {
  st: { status: string; mensagem: string | null }; etapa: number; est: Est; dedo: string; leitor: Leitor
  onCancelar: () => void; onDeNovo: () => void; onOutroDedo: () => void; onFechar: () => void
}) {
  const fim = !['PENDENTE', 'EM_ANDAMENTO'].includes(st.status)
  const falhou = fim && st.status !== 'CONCLUIDO'
  const repetida = !!st.mensagem?.includes('já está cadastrada')   // outro dedo não resolve: é outra pessoa
  const primeiro = est.nome.split(' ')[0]
  const qual = nomeDedo(dedo).toLowerCase()
  const passos: { titulo: string; texto: string }[] = [
    { titulo: `Leitor “${leitor.nome}” recebe o pedido`, texto: 'Leva até 2 segundos. A luz azul do leitor acende quando ele começa.' },
    { titulo: '1ª leitura', texto: `${primeiro} coloca o ${qual} no sensor e segura parado até o leitor pedir para retirar (até 30 s).` },
    { titulo: 'Retirar o dedo', texto: 'Tire o dedo do sensor por um instante.' },
    { titulo: '2ª leitura', texto: `Coloque o MESMO dedo (${qual}) de novo, na mesma posição, e segure parado.` },
    { titulo: 'Conferindo se a digital já existe', texto: st.status === 'EM_ANDAMENTO' && st.mensagem?.startsWith('Conferindo') ? `O leitor compara com as digitais já cadastradas ${st.mensagem.replace(/^.*\(/, '(')}. O estudante já pode tirar o dedo.` : 'O leitor compara com as digitais já cadastradas, para a mesma digital não ficar em duas pessoas.' },
    { titulo: 'Enviando ao Áxis', texto: 'O leitor envia a digital (protegida) para o sistema.' },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-xl bg-indigo-50 border border-indigo-100 p-3">
        <Fingerprint size={32} className="text-indigo-600 shrink-0" />
        <div className="text-sm">
          <p className="font-semibold text-slate-800">{est.nome}</p>
          <p className="text-slate-600">Dedo: <b>{nomeDedo(dedo)}</b> · Leitor: {leitor.nome}</p>
        </div>
      </div>

      <ol className="space-y-2">
        {passos.map((p, i) => {
          const feito = st.status === 'CONCLUIDO' || i < etapa
          const atual = !fim && i === etapa
          const erroAqui = falhou && i === etapa
          return (
            <li key={i} className={`flex gap-3 rounded-xl p-3 border ${erroAqui ? 'border-rose-200 bg-rose-50' : atual ? 'border-indigo-300 bg-indigo-50' : 'border-slate-100'}`}>
              <span className="mt-0.5 shrink-0">
                {erroAqui ? <AlertTriangle size={20} className="text-rose-600" />
                  : feito ? <CheckCircle2 size={20} className="text-emerald-600" />
                  : atual ? <Loader2 size={20} className="text-indigo-600 animate-spin" />
                  : <span className="block w-5 h-5 rounded-full border-2 border-slate-200 text-[11px] text-slate-400 text-center leading-4">{i + 1}</span>}
              </span>
              <div className="text-sm">
                <p className={`font-medium ${feito && !erroAqui ? 'text-slate-500' : 'text-slate-800'}`}>{p.titulo}</p>
                {(atual || erroAqui) && <p className="text-slate-600">{p.texto}</p>}
              </div>
            </li>
          )
        })}
      </ol>

      {st.status === 'CONCLUIDO' && (
        <p className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800">
          <b>Digital cadastrada!</b> O {qual} de {primeiro} já pode ser usado nas listas de assinatura.
        </p>
      )}
      {falhou && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800 space-y-1">
          <p><b>{st.status === 'CANCELADO' ? 'Cancelado' : 'Não deu certo'}:</b> {st.mensagem ?? 'sem detalhes'}</p>
          {st.status !== 'CANCELADO' && <p className="text-rose-700">{dicaDoErro(st.mensagem)}</p>}
        </div>
      )}

      {!fim ? (
        <button onClick={onCancelar} className="w-full text-sm text-slate-500 underline">Cancelar</button>
      ) : (
        <div className="flex gap-2">
          {st.status !== 'CONCLUIDO' && <button onClick={onDeNovo} className="flex-1 py-2 rounded-xl border border-slate-200">Tentar de novo</button>}
          {falhou && st.status !== 'CANCELADO' && !repetida && <button onClick={onOutroDedo} className="flex-1 py-2 rounded-xl border border-slate-200">Tentar com outro dedo</button>}
          <button onClick={onFechar} className="flex-1 py-2 rounded-xl bg-slate-800 text-white">Fechar</button>
        </div>
      )}
    </div>
  )
}
