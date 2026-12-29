'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import AppLayout from '@/components/layout/AppLayout'
import CarrosselCartoes, { type CartaoDoCarrossel } from '@/components/banco/CarrosselCartoes'
import Caixinhas from '@/components/banco/Caixinhas'
import { DotPattern } from '@/components/ui/dot-pattern'
import { useAuth } from '@/contexts/AuthContext'
import { useHideValues } from '@/contexts/HideValuesContext'
import { useMonth } from '@/contexts/MonthContext'
import { supabase } from '@/lib/supabase'
import {
  type DadosBanco, type Movimento, type EstadoBanco,
  categoriaPt, ehCaixinha, ehTransferencia, rotuloMovimento, diaLocal, rotuloDia, haQuanto, partesValor,
  nomeMes, mesCurto, quando,
} from '@/lib/banco'
import {
  RefreshCw, ArrowDownLeft, ArrowUpRight, ShoppingBag, ShoppingCart, Fuel, Receipt, PiggyBank,
  CreditCard, Utensils, Shirt, Pill, Car, AlertTriangle, Lock, CircleDot,
} from 'lucide-react'

type Aba = 'credito' | 'conta' | 'pix'
const ABAS: { id: Aba; rotulo: string }[] = [
  { id: 'credito', rotulo: 'Crédito' },
  { id: 'conta', rotulo: 'Conta' },
  { id: 'pix', rotulo: 'Transferências' },
]

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

function iconeDe(m: Movimento) {
  if (ehCaixinha(m)) return PiggyBank
  if (ehTransferencia(m)) return m.valor > 0 ? ArrowDownLeft : ArrowUpRight
  if (m.operacao === 'BOLETO') return Receipt
  switch (m.categoria) {
    case 'Groceries': return ShoppingCart
    case 'Gas stations': case 'Tolls and in vehicle payment': return Fuel
    case 'Eating out': return Utensils
    case 'Clothing': return Shirt
    case 'Pharmacy': return Pill
    case 'Vehicle maintenance': return Car
    case 'Credit card payment': return CreditCard
    default: return ShoppingBag
  }
}

/** Numero grande com os centavos esmaecidos. */
function Numero({ valor, oculto, tom }: { valor: number; oculto: boolean; tom?: 'bom' | 'ruim' }) {
  const { inteiro, centavos } = partesValor(valor)
  return (
    <div className={`nb-numero ${tom ? `is-${tom}` : ''}`}>
      {oculto ? <>R$ <span className="nb-oculto">••••</span></> : <>{inteiro}<small>{centavos}</small></>}
    </div>
  )
}

/** Lista de movimentos agrupada por dia. `sinal` diz como ler o valor. */
function ListaMovimentos({ itens, oculto, cartao }: { itens: Movimento[]; oculto: boolean; cartao?: boolean }) {
  const dias = useMemo(() => {
    const mapa = new Map<string, Movimento[]>()
    for (const m of itens) {
      const dia = diaLocal(cartao && m.data_compra ? m.data_compra : m.data)
      mapa.set(dia, [...(mapa.get(dia) ?? []), m])
    }
    return [...mapa.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1))
  }, [itens, cartao])

  const { maskTexto } = useHideValues()
  if (itens.length === 0) return <div className="nb-vazio">Nada por aqui neste período.</div>

  return (
    <div className="nb-lista">
      {dias.map(([dia, movs]) => (
        <section key={dia}>
          <h4 className="nb-dia">{rotuloDia(dia)}</h4>
          {movs.map(m => {
            const Icone = iconeDe(m)
            const { titulo, sub } = rotuloMovimento(m)
            // no cartao, compra e positiva e pagamento/estorno e negativo; na conta, entrada e positiva
            const entrada = cartao ? m.tipo === 'CREDIT' : m.valor > 0
            const valor = Math.abs(m.valor)
            return (
              <div key={m.id} className="nb-mov">
                <span className={`nb-mov-icone ${entrada ? 'is-entrada' : ''}`}><Icone size={16} /></span>
                <span className="nb-mov-texto">
                  <b>{maskTexto(cartao ? (m.descricao ?? '').replace(/\s\d+\/\d+$/, '') : titulo)}</b>
                  <small>
                    {cartao ? categoriaPt(m.categoria) : sub}
                    {m.parcelas ? ` · parcela ${m.parcela}/${m.parcelas}` : ''}
                    {cartao && m.cartao_final && !oculto ? ` · final ${m.cartao_final}` : ''}
                  </small>
                </span>
                <span className={`nb-mov-valor ${entrada ? 'is-entrada' : ''}`}>
                  {oculto ? '••••' : `${entrada ? '+' : '−'} ${brl(valor).replace('R$', '').trim()}`}
                </span>
              </div>
            )
          })}
        </section>
      ))}
    </div>
  )
}

/** Saidas e entradas acumuladas ao longo do mes. */
function GraficoFluxo({ movs, mes, oculto }: { movs: Movimento[]; mes: string; oculto: boolean }) {
  const { saidas, entradas, maximo, dias } = useMemo(() => {
    const [ano, m] = mes.split('-').map(Number)
    const dias = new Date(ano, m, 0).getDate()
    const s = new Array(dias).fill(0), e = new Array(dias).fill(0)
    for (const mov of movs) {
      const d = Number(diaLocal(mov.data).slice(8, 10)) - 1
      if (d < 0 || d >= dias) continue
      if (mov.valor < 0) s[d] += -mov.valor
      else e[d] += mov.valor
    }
    const hoje = diaLocal(new Date().toISOString())
    const ate = hoje.startsWith(mes) ? Number(hoje.slice(8, 10)) : dias
    const acumular = (v: number[]) => v.slice(0, ate).reduce<number[]>((acc, x) => [...acc, (acc.at(-1) ?? 0) + x], [])
    const sa = acumular(s), ea = acumular(e)
    return { saidas: sa, entradas: ea, maximo: Math.max(1, sa.at(-1) ?? 0, ea.at(-1) ?? 0), dias }
  }, [movs, mes])

  const L = 600, A = 150, margem = 8
  const ponto = (i: number, v: number) => [
    (i / Math.max(dias - 1, 1)) * L,
    A - margem - (v / maximo) * (A - margem * 2),
  ]
  const caminho = (serie: number[]) =>
    serie.map((v, i) => { const [x, y] = ponto(i, v); return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}` }).join(' ')
  const fim = saidas.length ? ponto(saidas.length - 1, saidas.at(-1)!) : null

  return (
    <div className="nb-grafico">
      <div className="nb-grafico-legenda">
        <span><i className="is-saida" /> Saídas <b>{oculto ? 'R$ ••••' : brl(saidas.at(-1) ?? 0)}</b></span>
        <span><i className="is-entrada" /> Entradas <b>{oculto ? 'R$ ••••' : brl(entradas.at(-1) ?? 0)}</b></span>
      </div>
      <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" role="img" aria-label="Entradas e saídas acumuladas no mês">
        <defs>
          <linearGradient id="nb-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.16" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map(f => <line key={f} x1="0" x2={L} y1={A * f} y2={A * f} className="nb-grafico-grade" />)}
        {entradas.length > 1 && <path d={caminho(entradas)} className="nb-grafico-linha is-entrada" />}
        {saidas.length > 1 && (
          <>
            <path d={`${caminho(saidas)} L${fim![0].toFixed(1)},${A} L0,${A} Z`} fill="url(#nb-area)" stroke="none" />
            <path d={caminho(saidas)} className="nb-grafico-linha is-saida" />
            <circle cx={fim![0]} cy={fim![1]} r="5" className="nb-grafico-ponto" />
          </>
        )}
      </svg>
      <div className="nb-grafico-eixo"><span>1</span><span>{Math.round(dias / 2)}</span><span>{dias}</span></div>
    </div>
  )
}

export default function NubankPage() {
  const { user, loading, signInAs } = useAuth()
  const { hidden, maskPct } = useHideValues()
  const { mes, ano, setMonth } = useMonth()
  const router = useRouter()

  const [dados, setDados] = useState<DadosBanco | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  // o servidor so entrega dados do banco se a senha foi digitada nas ultimas 24 h
  const [confirmar, setConfirmar] = useState(false)
  const [senha, setSenha] = useState('')
  const [erroSenha, setErroSenha] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [aba, setAba] = useState(0)
  const [faturaSel, setFaturaSel] = useState<string | null>(null)
  const [movsPorMes, setMovsPorMes] = useState<Record<string, Movimento[]>>({})
  const [mostrarCaixinha, setMostrarCaixinha] = useState(false)
  const [aguardando, setAguardando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [semConexao, setSemConexao] = useState(false)
  const [, setRelogio] = useState(0)

  const mesSel = `${ano}-${String(mes).padStart(2, '0')}`

  useEffect(() => {
    if (!loading && !user) router.push('/login')
  }, [user, loading, router])

  const carregar = useCallback(async () => {
    const r = await supabase.api('/api/banco')
    if (r.error) {
      if (r.error.code === 'REAUTH') { setConfirmar(true); return null }
      if (r.error.code === 'SENHA_FRACA') return null // o layout ja esta pedindo a troca
      if (r.error.code === 'BANCO_SEM_CONEXAO') { setSemConexao(true); return null }
      setErro(r.error.message ?? 'Não foi possível carregar.')
      return null
    }
    setErro(null)
    setConfirmar(false)
    setDados(r.data as DadosBanco)
    return r.data as DadosBanco
  }, [])

  // Ao abrir: confere com a Pluggy agora e carrega. Depois, a cada minuto.
  useEffect(() => {
    if (!user) return
    let vivo = true
    ;(async () => {
      await carregar()
      await supabase.api('/api/banco/verificar', { method: 'POST' })
      if (vivo) await carregar()
    })()
    const dadosT = setInterval(carregar, 60_000)
    const relogioT = setInterval(() => setRelogio(n => n + 1), 20_000)
    return () => { vivo = false; clearInterval(dadosT); clearInterval(relogioT) }
  }, [user, carregar])

  const contaBanco = dados?.contas.find(c => c.tipo === 'BANK') ?? null
  const contaCartao = dados?.contas.find(c => c.tipo === 'CREDIT') ?? null

  // movimentos da conta no mes selecionado (abas Conta e Transferencias)
  const carregarMes = useCallback(async (forcar = false) => {
    if (!contaBanco) return
    if (!forcar && movsPorMes[mesSel]) return
    const r = await supabase.api(`/api/banco/transacoes?conta=${contaBanco.id}&mes=${mesSel}`)
    if (!r.error) setMovsPorMes(m => ({ ...m, [mesSel]: (r.data as { transacoes: Movimento[] }).transacoes }))
  }, [contaBanco, mesSel, movsPorMes])

  useEffect(() => { carregarMes() }, [carregarMes])

  // a copia mudou (nova sincronizacao): os meses ja carregados ficam velhos
  const marca = dados?.estado.sincronizadoEm
  useEffect(() => { if (marca) { setMovsPorMes({}) } }, [marca])

  // ---- cartao: faturas ----
  const faturas = useMemo(() => {
    const mapa = new Map<string, Movimento[]>()
    for (const m of dados?.cartao ?? []) {
      if (!m.fatura) continue
      mapa.set(m.fatura, [...(mapa.get(m.fatura) ?? []), m])
    }
    return [...mapa.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([mesF, itens]) => ({
      mes: mesF,
      itens,
      total: itens.filter(i => i.tipo === 'DEBIT').reduce((s, i) => s + i.valor, 0),
      creditos: itens.filter(i => i.tipo === 'CREDIT').reduce((s, i) => s + Math.abs(i.valor), 0),
      aberta: itens.some(i => i.status === 'PENDING'),
    }))
  }, [dados])

  const faturaAberta = faturas.find(f => f.aberta)?.mes ?? faturas.at(-1)?.mes ?? null
  const faturaAtiva = faturas.find(f => f.mes === (faturaSel ?? faturaAberta)) ?? null

  // ---- conta ----
  const guardado = dados?.investimentos ? dados.investimentos.reduce((s, i) => s + i.saldo, 0) : null
  const movsMes = movsPorMes[mesSel] ?? null
  const semCaixinha = useMemo(() => (movsMes ?? []).filter(m => !ehCaixinha(m)), [movsMes])
  const transferencias = useMemo(() => semCaixinha.filter(ehTransferencia), [semCaixinha])
  const soma = (l: Movimento[], f: (m: Movimento) => boolean) => l.filter(f).reduce((s, m) => s + Math.abs(m.valor), 0)

  const faixaMeses = useMemo(() => {
    const agora = new Date()
    const fim = Math.max(agora.getFullYear() * 12 + agora.getMonth(), ano * 12 + (mes - 1))
    return Array.from({ length: 6 }, (_, i) => {
      const k = fim - 5 + i
      return { ano: Math.floor(k / 12), mes: (k % 12) + 1, chave: `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}` }
    })
  }, [mes, ano])

  // ---- atualizar ----
  // A Pluggy so aceita o pedido de atualizacao feito no site dela: em conexao
  // de uso pessoal a API recusa (MEU_PLUGGY_ITEM_UPDATE_NOT_ALLOWED) e o site
  // nao abre dentro de outro. Entao o botao abre uma janela pequena, o app fica
  // conferindo e fecha a janela quando a leitura nova chega.
  const estado: EstadoBanco | null = dados?.estado ?? null
  const vivo = useRef(true)
  useEffect(() => { vivo.current = true; return () => { vivo.current = false } }, [])

  async function atualizar() {
    const antes = estado?.bancoAtualizadoEm ?? null
    const [l, a] = [480, 760]
    // sem `noopener`: com ele o app perde o controle e nao consegue fechar
    const janela = window.open('https://passport.pluggy.ai/', 'pluggy', `popup,width=${l},height=${a},left=${Math.max(0, window.screenX + (window.outerWidth - l) / 2)},top=${Math.max(0, window.screenY + (window.outerHeight - a) / 2)}`)
    if (!janela) { setAviso('O navegador bloqueou a janela da Pluggy. Libere os pop-ups deste site e toque de novo.'); return }
    setAguardando(true)
    setAviso('Toque em Atualizar na janela da Pluggy. Ela fecha sozinha quando os dados chegarem.')
    let ate = Date.now() + 5 * 60_000
    let fechou = false
    while (Date.now() < ate && vivo.current) {
      await new Promise(ok => setTimeout(ok, 6_000))
      if (!vivo.current) return
      // fechou a janela: espera so mais um pouco, para nao prender o botao
      if (janela.closed && !fechou) { fechou = true; ate = Math.min(ate, Date.now() + 60_000) }
      await supabase.api('/api/banco/verificar', { method: 'POST' })
      const novo = await carregar()
      if (novo && novo.estado.bancoAtualizadoEm !== antes) {
        janela.close()
        setAviso('Pronto, dados atualizados.')
        setAguardando(false)
        return
      }
    }
    if (!vivo.current) return
    setAviso('Ainda não chegou leitura nova. O app continua conferindo a cada 10 minutos.')
    setAguardando(false)
  }

  async function confirmarSenha(e: React.FormEvent) {
    e.preventDefault()
    if (!user || !senha) return
    setConfirmando(true)
    setErroSenha('')
    const { error } = await signInAs(user.dono, senha)
    setConfirmando(false)
    if (error) { setErroSenha(error); return }
    setSenha('')
    setConfirmar(false)
    carregar()
  }

  // ---- telas de borda ----
  if (semConexao) {
    return (
      <AppLayout>
        <div className="nb-bloqueio">
          <Lock size={28} />
          <h1>Nenhum banco conectado</h1>
          <p>O Nubank de {user?.nome} ainda não foi conectado a este perfil.</p>
        </div>
      </AppLayout>
    )
  }

  if (confirmar && !dados) {
    return (
      <AppLayout>
        <form className="nb-bloqueio" onSubmit={confirmarSenha}>
          <Lock size={28} />
          <h1>Confirme sua senha</h1>
          <p>Para abrir os dados do banco, o app pede a senha de novo uma vez por dia.</p>
          <input
            className="form-input" type="password" placeholder="Sua senha" autoFocus autoComplete="current-password"
            value={senha} onChange={e => setSenha(e.target.value)} style={{ textAlign: 'center' }}
          />
          {erroSenha && <div className="nb-aviso is-erro" role="alert"><AlertTriangle size={15} /> {erroSenha}</div>}
          <button className="btn btn-primary w-full" type="submit" disabled={!senha || confirmando}>
            {confirmando ? 'Conferindo…' : 'Abrir o Nubank'}
          </button>
        </form>
      </AppLayout>
    )
  }

  const cartoes: CartaoDoCarrossel[] = [
    {
      id: 'credito', tema: 'credito', rotulo: 'Crédito',
      detalhe: contaCartao ? `${(contaCartao.nivel ?? '').toLowerCase()} •••• ${hidden ? '••••' : contaCartao.final ?? ''}`.trim() : 'cartão',
      numero: `•••• •••• •••• ${(!hidden && contaCartao?.final) || '••••'}`, titular: (user?.nome ?? '').toUpperCase(),
    },
    {
      id: 'conta', tema: 'conta', rotulo: 'Conta',
      detalhe: contaBanco ? `débito •••${hidden ? '•' : contaBanco.final ?? ''}` : 'conta',
      numero: `conta •••${hidden ? '•' : contaBanco?.final ?? ''}`, titular: (user?.nome ?? '').toUpperCase(),
    },
    {
      id: 'pix', tema: 'pix', rotulo: 'Transferências',
      detalhe: 'pix e ted', numero: 'pix · ted', titular: (user?.nome ?? '').toUpperCase(),
    },
  ]
  const abaAtual = ABAS[aba].id
  // a Pluggy informa o vencimento da ultima fatura fechada, que pode ja ter passado
  const vencida = !!contaCartao?.vencimento && contaCartao.vencimento.slice(0, 10) < diaLocal(new Date().toISOString())
  const usado = contaCartao?.limite ? Math.min(100, ((contaCartao.limite - (contaCartao.disponivel ?? 0)) / contaCartao.limite) * 100) : 0
  const dataCurta = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', timeZone: 'UTC' }).replace('.', '') : '—')

  return (
    <AppLayout>
      <div className="nb">
        <header className="nb-topo reveal">
          <div>
            <h1 className="page-title">Meu Nubank</h1>
            <p className="page-subtitle">Cartão, conta e transferências, direto do banco</p>
          </div>
          {estado && (
            <div className="nb-sync">
              <span className={`nb-sync-ponto ${estado.erro ? 'is-erro' : ''}`} />
              <span className="nb-sync-texto">
                <b>{estado.erro ? 'Conexão com problema' : `Banco lido ${quando(estado.bancoAtualizadoEm)}`}</b>
                <small>
                  {estado.proximaLeitura ? `próxima leitura ${quando(estado.proximaLeitura)} · ` : ''}
                  conferido {haQuanto(estado.verificadoEm)}
                </small>
              </span>
              <button
                className="btn btn-secondary btn-sm" onClick={atualizar} disabled={aguardando}
                title="Abre a Pluggy para buscar os dados mais recentes do banco"
              >
                <RefreshCw size={14} className={aguardando ? 'animate-spin' : undefined} />
                {aguardando ? 'Aguardando…' : 'Atualizar'}
              </button>
            </div>
          )}
        </header>

        {aviso && !estado?.erro && <div className="nb-aviso" role="status"><RefreshCw size={15} /> {aviso}</div>}
        {estado?.erro && (
          <div className="nb-aviso is-erro" role="status"><AlertTriangle size={15} /> {estado.erro}</div>
        )}
        {erro && !dados && <div className="nb-aviso is-erro" role="alert"><AlertTriangle size={15} /> {erro}</div>}

        <div className="nb-grade">
          {/* ---------- painel escuro: seletor 3D ---------- */}
          <aside className="nb-palco has-dots reveal" style={{ '--reveal-i': 1 } as React.CSSProperties}>
            <DotPattern color="rgba(255,255,255,0.5)" opacity={0.28} size={20} fade="center" />
            <div className="nb-palco-topo">
              <span>Seus cartões</span>
              <small>arraste, clique ou use as setas</small>
            </div>
            <CarrosselCartoes cartoes={cartoes} selecionado={aba} aoSelecionar={setAba} />
            <div className="nb-abas" role="tablist" aria-label="O que mostrar">
              {ABAS.map((a, i) => (
                <button key={a.id} role="tab" aria-selected={i === aba} className={i === aba ? 'is-ativa' : ''} onClick={() => setAba(i)}>
                  {a.rotulo}
                </button>
              ))}
            </div>
          </aside>

          {/* ---------- conteudo do cartao escolhido ---------- */}
          <div className="nb-coluna" key={abaAtual}>
            {!dados ? (
              <div className="nb-card nb-carregando"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>
            ) : abaAtual === 'credito' ? (
              <>
                <section className="nb-card reveal">
                  <span className="kpi-label">Usado no cartão</span>
                  <Numero valor={contaCartao?.saldo ?? 0} oculto={hidden} />
                  <div className="nb-limite">
                    <div className="nb-limite-barra"><i style={{ width: `${usado}%` }} className={usado > 90 ? 'is-alto' : ''} /></div>
                    <div className="nb-limite-legenda">
                      <span>{maskPct(`${usado.toFixed(0)}%`)} do limite usado</span>
                      <span>{hidden ? 'R$ ••••' : brl(contaCartao?.disponivel ?? 0)} disponíveis de {hidden ? 'R$ ••••' : brl(contaCartao?.limite ?? 0)}</span>
                    </div>
                  </div>
                  <div className="nb-stats">
                    {vencida ? (
                      <div><small>Última fatura venceu</small><b>{dataCurta(contaCartao?.vencimento ?? null)}</b></div>
                    ) : (
                      <div><small>Vencimento</small><b>{dataCurta(contaCartao?.vencimento ?? null)}</b></div>
                    )}
                    {vencida ? (
                      <div><small>Fatura aberta</small><b>{faturaAberta ? nomeMes(faturaAberta) : '—'}</b></div>
                    ) : (
                      <div><small>Pagamento mínimo</small><b>{hidden ? 'R$ ••••' : brl(contaCartao?.minimo ?? 0)}</b></div>
                    )}
                    <div><small>Bandeira</small><b>{(contaCartao?.bandeira ?? '—').toLowerCase()}</b></div>
                  </div>
                </section>

                <section className="nb-card reveal" style={{ '--reveal-i': 1 } as React.CSSProperties}>
                  <div className="nb-card-topo">
                    <h3>Compras por fatura</h3>
                    <div className="nb-chips" role="tablist" aria-label="Fatura">
                      {faturas.map(f => (
                        <button key={f.mes} role="tab" aria-selected={f.mes === faturaAtiva?.mes}
                          className={f.mes === faturaAtiva?.mes ? 'is-ativa' : ''} onClick={() => setFaturaSel(f.mes)}>
                          {nomeMes(f.mes).slice(0, 3)}{f.aberta && f.mes === faturaAberta ? ' · aberta' : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                  {faturaAtiva && (
                    <p className="nb-resumo">
                      Fatura de <b>{nomeMes(faturaAtiva.mes)}</b>: {faturaAtiva.itens.filter(i => i.tipo === 'DEBIT').length} compras,{' '}
                      <b>{hidden ? 'R$ ••••' : brl(faturaAtiva.total)}</b>
                      {faturaAtiva.creditos > 0 && <> · pagamentos e estornos <b>{hidden ? 'R$ ••••' : brl(faturaAtiva.creditos)}</b></>}
                    </p>
                  )}
                  <ListaMovimentos itens={faturaAtiva?.itens ?? []} oculto={hidden} cartao />
                </section>
              </>
            ) : (
              <>
                <section className="nb-card reveal">
                  <div className="nb-card-topo">
                    <span className="kpi-label">{abaAtual === 'conta' ? 'Saldo em conta' : `Transferências em ${nomeMes(mesSel)}`}</span>
                    <div className="nb-meses" role="tablist" aria-label="Mês">
                      {faixaMeses.map(m => (
                        <button key={m.chave} role="tab" aria-selected={m.chave === mesSel}
                          className={m.chave === mesSel ? 'is-ativa' : ''} onClick={() => setMonth(m.mes, m.ano)}>
                          <b>{String(m.mes).padStart(2, '0')}</b><small>{mesCurto(m.chave)}</small>
                        </button>
                      ))}
                    </div>
                  </div>

                  {abaAtual === 'conta' ? (
                    <>
                      <Numero valor={contaBanco?.saldo ?? 0} oculto={hidden} />
                      <p className="nb-nota">
                        <CircleDot size={12} />
                        {guardado === null ? 'Não inclui o dinheiro guardado em caixinhas.' : <>Fora daqui, tem mais {hidden ? 'R$ ••••' : brl(guardado)} em caixinhas.</>}
                      </p>
                      <div className="nb-stats">
                        <div><small>Saíram em {nomeMes(mesSel).toLowerCase()}</small><b>{hidden ? 'R$ ••••' : brl(soma(semCaixinha, m => m.valor < 0))}</b></div>
                        <div><small>Entraram</small><b className="is-bom">{hidden ? 'R$ ••••' : brl(soma(semCaixinha, m => m.valor > 0))}</b></div>
                        <div><small>Movimentos</small><b>{semCaixinha.length}</b></div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="nb-duplo">
                        <div><small>Recebido</small><Numero valor={soma(transferencias, m => m.valor > 0)} oculto={hidden} tom="bom" /></div>
                        <div><small>Enviado</small><Numero valor={soma(transferencias, m => m.valor < 0)} oculto={hidden} /></div>
                      </div>
                      <div className="nb-stats">
                        <div><small>Transferências</small><b>{transferencias.length}</b></div>
                        <div><small>Recebidas</small><b>{transferencias.filter(m => m.valor > 0).length}</b></div>
                        <div><small>Enviadas</small><b>{transferencias.filter(m => m.valor < 0).length}</b></div>
                      </div>
                    </>
                  )}
                </section>

                {abaAtual === 'conta' && dados.investimentos && (
                  <Caixinhas itens={dados.investimentos} movs={movsMes} mes={mesSel} />
                )}

                {abaAtual === 'conta' && (
                  <section className="nb-card reveal" style={{ '--reveal-i': 1 } as React.CSSProperties}>
                    <div className="nb-card-topo"><h3>Fluxo de {nomeMes(mesSel).toLowerCase()}</h3></div>
                    <GraficoFluxo movs={semCaixinha} mes={mesSel} oculto={hidden} />
                  </section>
                )}

                <section className="nb-card reveal" style={{ '--reveal-i': 2 } as React.CSSProperties}>
                  <div className="nb-card-topo">
                    <h3>{abaAtual === 'conta' ? 'Movimentos' : 'Quem enviou e quem recebeu'}</h3>
                    {abaAtual === 'conta' && (
                      <label className="nb-chave">
                        <input type="checkbox" checked={mostrarCaixinha} onChange={e => setMostrarCaixinha(e.target.checked)} />
                        mostrar caixinha
                      </label>
                    )}
                  </div>
                  {movsMes === null
                    ? <div className="nb-carregando"><div className="skeleton" /><div className="skeleton" /></div>
                    : <ListaMovimentos
                        itens={abaAtual === 'pix' ? transferencias : mostrarCaixinha ? movsMes : semCaixinha}
                        oculto={hidden}
                      />}
                </section>
              </>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  )
}
