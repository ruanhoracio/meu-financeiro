'use client'
import { useState, useEffect } from 'react'
import AppLayout from '@/components/layout/AppLayout'
import { useAuth } from '@/contexts/AuthContext'
import { useHideValues } from '@/contexts/HideValuesContext'
import { useMonth } from '@/contexts/MonthContext'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { formatCurrency } from '@/lib/utils'
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend
} from 'recharts'
import {
  TrendingUp, Wallet, CheckCircle,
  Clock, Sparkles, Plus, DollarSign, Edit3, Save, X,
  ArrowUpRight, ArrowDownRight, Minus, AlertTriangle, Lightbulb,
  PartyPopper, Layers, Briefcase
} from 'lucide-react'
import type { Lancamento, Categoria } from '@/lib/database.types'
import { DotPattern } from '@/components/ui/dot-pattern'
import FaturaDashboard from '@/components/FaturaDashboard'

const COLORS = ['#0A1F3B','#1E3A5F','#335379','#5E7B9E','#93A8C2','#B85C5C','#A14848','#1F8A5B','#3FA37A','#6B7A99','#8C7B9E','#C4CFDD']

const MESES_NOMES = [
  '', 'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
]

type CategoryComparison = {
  id: string
  name: string
  icone: string
  valAtual: number
  valAnterior: number
  diff: number
  pctChange: number
}

export default function DashboardPage() {
  const { user, loading, currentView } = useAuth()
  const { mes, ano } = useMonth()
  const { mask, maskTexto, maskPct, hidden } = useHideValues()
  const router = useRouter()
  
  const [todos, setTodos] = useState<Lancamento[]>([])
  const [prevTodos, setPrevTodos] = useState<Lancamento[]>([])
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [renda, setRenda] = useState(0)
  const [freelas, setFreelas] = useState({ total: 0, qtd: 0, pendente: 0, qtdPendente: 0 })
  const [prevRenda, setPrevRenda] = useState(0)
  const [rendaInput, setRendaInput] = useState('')
  const [editingRenda, setEditingRenda] = useState(false)
  const [historico, setHistorico] = useState<{ mes: string; contas: number; cartao: number }[]>([])
  const [loadingData, setLoadingData] = useState(true)

  // Abas "So contas" / "Com cartao de credito": todos os numeros da tela seguem
  // a escolha. Ela fica guardada neste aparelho.
  const [comCartao, setComCartao] = useState(true)
  useEffect(() => { setComCartao(localStorage.getItem('dashboard_cartao') !== 'nao') }, [])
  const escolher = (sim: boolean) => {
    setComCartao(sim)
    localStorage.setItem('dashboard_cartao', sim ? 'sim' : 'nao')
  }
  const visiveis = (lista: Lancamento[]) => comCartao ? lista : lista.filter(l => l.origem !== 'cartao')
  const lancamentos = visiveis(todos)
  const prevLancamentos = visiveis(prevTodos)
  const last6 = historico.map(h => ({ mes: h.mes, total: h.contas + (comCartao ? h.cartao : 0) }))

  const prevMes = mes === 1 ? 12 : mes - 1
  const prevAno = mes === 1 ? ano - 1 : ano

  useEffect(() => {
    if (!loading && !user) router.push('/login')
  }, [user, loading, router])

  useEffect(() => {
    if (user) {
      loadData()
    }
  }, [mes, ano, currentView, user])

  async function loadData() {
    setLoadingData(true)
    await Promise.all([
      loadLancamentos(),
      loadPrevLancamentos(),
      loadCategorias(),
      loadRenda(),
      loadLast6()
    ])
    setLoadingData(false)
  }

  async function loadLancamentos() {
    let query = supabase.from('lancamentos').select('*').eq('mes', mes).eq('ano', ano)
    if (currentView !== 'conjunto') {
      query = query.or(`dono.eq.${currentView},dono.eq.conjunto`)
    }
    const { data } = await query.order('created_at', { ascending: false })
    setTodos(data || [])
  }

  async function loadPrevLancamentos() {
    let query = supabase.from('lancamentos').select('*').eq('mes', prevMes).eq('ano', prevAno)
    if (currentView !== 'conjunto') {
      query = query.or(`dono.eq.${currentView},dono.eq.conjunto`)
    }
    const { data } = await query
    setPrevTodos(data || [])
  }

  async function loadCategorias() {
    const { data } = await supabase.from('categorias').select('*').order('nome')
    setCategorias(data || [])
  }

  async function loadRenda() {
    async function loadFreelaTotal(donoFilter?: string) {
      let q = supabase.from('freelas').select('valor,recebido').eq('mes', mes).eq('ano', ano)
      if (donoFilter) q = q.eq('dono', donoFilter)
      const { data } = await q
      const linhas = data || []
      const recebidos = linhas.filter((f: any) => f.recebido)
      const pendentes = linhas.filter((f: any) => !f.recebido)
      return {
        total: recebidos.reduce((s: number, f: any) => s + Number(f.valor), 0),
        qtd: recebidos.length,
        pendente: pendentes.reduce((s: number, f: any) => s + Number(f.valor), 0),
        qtdPendente: pendentes.length,
      }
    }

    if (currentView === 'conjunto') {
      const [dEu, dEsposa, fEu, fEsposa] = await Promise.all([
        supabase.from('rendas').select('valor').eq('dono', 'eu').eq('mes', mes).eq('ano', ano).maybeSingle(),
        supabase.from('rendas').select('valor').eq('dono', 'esposa').eq('mes', mes).eq('ano', ano).maybeSingle(),
        loadFreelaTotal('eu'),
        loadFreelaTotal('esposa'),
      ])
      // Freela nao entra no salario: tem card proprio no dashboard.
      const totalRenda = (dEu.data?.valor || 0) + (dEsposa.data?.valor || 0)
      setFreelas({
        total: fEu.total + fEsposa.total,
        qtd: fEu.qtd + fEsposa.qtd,
        pendente: fEu.pendente + fEsposa.pendente,
        qtdPendente: fEu.qtdPendente + fEsposa.qtdPendente,
      })
      setRenda(totalRenda)
      setRendaInput(totalRenda.toString())

      const [pEu, pEsposa] = await Promise.all([
        supabase.from('rendas').select('valor').eq('dono', 'eu').eq('mes', prevMes).eq('ano', prevAno).maybeSingle(),
        supabase.from('rendas').select('valor').eq('dono', 'esposa').eq('mes', prevMes).eq('ano', prevAno).maybeSingle(),
      ])
      setPrevRenda((pEu.data?.valor || 0) + (pEsposa.data?.valor || 0))
    } else {
      const [d, f] = await Promise.all([
        supabase.from('rendas').select('valor').eq('dono', currentView).eq('mes', mes).eq('ano', ano).maybeSingle(),
        loadFreelaTotal(currentView),
      ])
      const totalRenda = d.data?.valor || 0
      setFreelas(f)
      setRenda(totalRenda)
      setRendaInput(totalRenda.toString())

      const pd = await supabase.from('rendas').select('valor')
        .eq('dono', currentView).eq('mes', prevMes).eq('ano', prevAno).maybeSingle()
      setPrevRenda(pd.data?.valor || 0)
    }
  }

  async function loadLast6() {
    const now = new Date()
    const months = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      months.push({ mes: d.getMonth() + 1, ano: d.getFullYear() })
    }

    const results = await Promise.all(months.map(async ({ mes: m, ano: a }) => {
      let query = supabase.from('lancamentos').select('valor,origem').eq('mes', m).eq('ano', a)
      if (currentView !== 'conjunto') {
        query = query.or(`dono.eq.${currentView},dono.eq.conjunto`)
      }
      const { data } = await query
      const somar = (cartao: boolean) => (data || [])
        .filter((l: any) => (l.origem === 'cartao') === cartao)
        .reduce((s: number, l: any) => s + Number(l.valor), 0)
      const meses = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']
      return { mes: meses[m - 1], contas: somar(false), cartao: somar(true) }
    }))
    setHistorico(results)
  }

  async function saveRenda() {
    const valor = parseFloat(rendaInput.replace(',', '.'))
    if (isNaN(valor)) return
    const dono = currentView === 'conjunto' ? 'eu' : currentView
    await supabase.from('rendas').upsert({
      user_id: user?.id || '00000000-0000-0000-0000-000000000001',
      dono,
      mes,
      ano,
      valor,
    }, { onConflict: 'dono,mes,ano' })
    setRenda(valor)
    setEditingRenda(false)
  }

  // Métricas do Mês Atual
  const totalAtual = lancamentos.reduce((s, l) => s + Number(l.valor), 0)
  const totalPagoAtual = lancamentos.filter(l => l.status === 'pago').reduce((s, l) => s + Number(l.valor), 0)
  const totalAguardandoAtual = lancamentos.filter(l => l.status !== 'pago').reduce((s, l) => s + Number(l.valor), 0)
  const sobraAtual = renda - totalAtual

  // Métricas do Mês Anterior
  const totalAnterior = prevLancamentos.reduce((s, l) => s + Number(l.valor), 0)
  const totalPagoAnterior = prevLancamentos.filter(l => l.status === 'pago').reduce((s, l) => s + Number(l.valor), 0)
  const totalAguardandoAnterior = prevLancamentos.filter(l => l.status !== 'pago').reduce((s, l) => s + Number(l.valor), 0)

  // Variacao percentual vs mes anterior. null quando nao ha base de comparacao.
  const pctDelta = (atual: number, anterior: number): number | null =>
    anterior > 0 ? ((atual - anterior) / anterior) * 100 : null

  // Badge de variacao. `bomQuandoSobe` define a cor: gasto subindo e ruim,
  // pago subindo e bom. A seta continua mostrando a direcao real.
  function DeltaBadge({ delta, bomQuandoSobe }: { delta: number | null; bomQuandoSobe: boolean }) {
    if (hidden) return null
    if (delta === null) return <span className="kpi-delta kpi-delta-neutral">Novo</span>
    if (Math.abs(delta) < 0.05) return <span className="kpi-delta kpi-delta-neutral"><Minus size={12} /> 0%</span>
    const subiu = delta > 0
    const bom = subiu === bomQuandoSobe
    return (
      <span className={`kpi-delta ${bom ? 'kpi-delta-good' : 'kpi-delta-bad'}`}>
        {subiu ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
        {subiu ? '+' : ''}{delta.toFixed(1)}%
      </span>
    )
  }
  const tomKpi = (delta: number | null, bomQuandoSobe: boolean) =>
    hidden || delta === null || Math.abs(delta) < 0.05 ? 'kpi-neutral' : (delta > 0) === bomQuandoSobe ? 'kpi-good' : 'kpi-bad'

  // Comparações de Mês a Mês (MoM)
  const diffTotal = totalAtual - totalAnterior
  const pctDiffTotal = totalAnterior > 0 ? ((totalAtual - totalAnterior) / totalAnterior) * 100 : 0
  const economizou = diffTotal < 0

  // Comparação por Categoria
  const catComparisonList: CategoryComparison[] = []
  const catSet = new Set<string>()
  lancamentos.forEach(l => l.categoria_id && catSet.add(l.categoria_id))
  prevLancamentos.forEach(l => l.categoria_id && catSet.add(l.categoria_id))

  catSet.forEach(catId => {
    const cat = categorias.find(c => c.id === catId)
    const name = cat?.nome || 'Sem categoria'
    const icone = cat?.icone || '📦'
    const valAtual = lancamentos.filter(l => l.categoria_id === catId).reduce((s, l) => s + Number(l.valor), 0)
    const valAnterior = prevLancamentos.filter(l => l.categoria_id === catId).reduce((s, l) => s + Number(l.valor), 0)
    const diff = valAtual - valAnterior
    const pctChange = valAnterior > 0 ? ((valAtual - valAnterior) / valAnterior) * 100 : valAtual > 0 ? 100 : 0

    catComparisonList.push({ id: catId, name, icone, valAtual, valAnterior, diff, pctChange })
  })

  // Ordenar categorias por maior valor atual
  catComparisonList.sort((a, b) => b.valAtual - a.valAtual)

  // Encontrar maior aumento e maior economia por categoria
  const catMaiorAumento = [...catComparisonList].filter(c => c.diff > 0).sort((a, b) => b.diff - a.diff)[0]
  const catMaiorEconomia = [...catComparisonList].filter(c => c.diff < 0).sort((a, b) => a.diff - b.diff)[0]

  // Dados para Pie Chart
  const catMap: Record<string, number> = {}
  lancamentos.forEach(l => {
    const cat = categorias.find(c => c.id === l.categoria_id)
    const nome = cat ? `${cat.icone} ${cat.nome}` : '📦 Outros'
    catMap[nome] = (catMap[nome] || 0) + Number(l.valor)
  })
  const pieData = Object.entries(catMap).map(([name, value]) => ({ name, value }))

  // O numero real pode passar de 100% (gasto acima do salario); so a
  // largura da barra e limitada, para o label nao esconder o estouro.
  const pctGasto = renda > 0 ? (totalAtual / renda) * 100 : 0
  const pctBarra = Math.min(pctGasto, 100)

  return (
    <AppLayout>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard Financeiro</h1>
          <p className="page-subtitle">
            Visão Geral e Comparativo — {MESES_NOMES[mes]} / {ano} ({currentView === 'eu' ? user?.nome || 'Ruan' : currentView === 'esposa' ? 'Karol' : 'Conjunto (Ruan & Karol)'})
          </p>
        </div>
        <button
          id="btn-novo-lancamento-dash"
          className="btn btn-primary"
          onClick={() => router.push('/contas')}
        >
          <Plus size={16} />
          Nova Conta
        </button>
      </div>

      <div className="dash-abas" role="group" aria-label="O que somar">
        <button aria-pressed={!comCartao} onClick={() => escolher(false)}>Só contas</button>
        <button aria-pressed={comCartao} onClick={() => escolher(true)}>Com cartão de crédito</button>
      </div>

      {/* Caixa de Insights e Avisos Inteligentes (Caixinha Pedida pelo Usuário) */}
      <div
        className="card card-p"
        style={{
          marginBottom: '1.5rem',
          display: hidden ? 'none' : undefined, // o aviso conta se gastou mais ou menos
          background: economizou
            ? 'linear-gradient(135deg, rgba(31, 138, 91, 0.12), rgba(31, 138, 91, 0.03))'
            : diffTotal > 0
            ? 'linear-gradient(135deg, rgba(184, 58, 58, 0.12), rgba(184, 58, 58, 0.03))'
            : 'linear-gradient(135deg, var(--color-primary-muted), var(--color-bg-card))',
          border: `1.5px solid ${economizou ? 'rgba(31, 138, 91, 0.3)' : diffTotal > 0 ? 'rgba(184, 58, 58, 0.3)' : 'var(--color-primary-muted)'}`,
          boxShadow: 'var(--shadow-md)',
          borderRadius: 'var(--radius-lg)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 'var(--radius-lg)',
              background: economizou ? 'var(--success)' : diffTotal > 0 ? 'var(--danger)' : 'var(--color-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'white',
              flexShrink: 0,
              boxShadow: 'var(--shadow-sm)'
            }}
          >
            {economizou ? <PartyPopper size={26} /> : diffTotal > 0 ? <AlertTriangle size={26} /> : <Lightbulb size={26} />}
          </div>

          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--color-text)' }}>
                {economizou
                  ? `🎉 Ótima notícia! Você diminuiu suas contas em ${mask(formatCurrency(Math.abs(diffTotal)))}!`
                  : diffTotal > 0
                  ? `⚠️ Atenção! Seus gastos aumentaram em ${mask(formatCurrency(diffTotal))} neste mês.`
                  : `⚖️ Seus gastos estão idênticos ao mês anterior (${MESES_NOMES[prevMes]}).`}
              </span>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '0.2rem 0.6rem',
                  borderRadius: 'var(--radius-md)',
                  background: economizou ? 'rgba(31, 138, 91, 0.2)' : diffTotal > 0 ? 'rgba(184, 58, 58, 0.2)' : 'var(--color-primary-muted)',
                  color: economizou ? 'var(--success)' : diffTotal > 0 ? 'var(--danger)' : 'var(--color-primary)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                {economizou ? <ArrowDownRight size={14} /> : diffTotal > 0 ? <ArrowUpRight size={14} /> : <Minus size={14} />}
                {totalAnterior > 0 ? `${Math.abs(pctDiffTotal).toFixed(1)}%` : 'Novo mês'} vs {MESES_NOMES[prevMes]}
              </span>
            </div>

            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: 0 }}>
              {economizou ? (
                <>
                  Você gastou <strong>{mask(formatCurrency(totalAtual))}</strong> em {MESES_NOMES[mes]}, contra <strong>{mask(formatCurrency(totalAnterior))}</strong> em {MESES_NOMES[prevMes]}.
                  {catMaiorEconomia && <> A categoria onde você mais economizou foi <strong>{catMaiorEconomia.icone} {catMaiorEconomia.name}</strong> (-{mask(formatCurrency(Math.abs(catMaiorEconomia.diff)))}).</>}
                </>
              ) : diffTotal > 0 ? (
                <>
                  Seu total de contas em {MESES_NOMES[mes]} é de <strong>{mask(formatCurrency(totalAtual))}</strong> (em {MESES_NOMES[prevMes]} foi {mask(formatCurrency(totalAnterior))}).
                  {catMaiorAumento && <> O maior aumento ocorreu em <strong>{catMaiorAumento.icone} {catMaiorAumento.name}</strong> (+{mask(formatCurrency(catMaiorAumento.diff))}).</>}
                </>
              ) : (
                <>Suas despesas permaneceram estáveis. Mantenha o controle do seu orçamento!</>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Renda e Sobra */}
      <div className="goal-card reveal" style={{ '--reveal-i': 0 } as React.CSSProperties}>
        <DotPattern color="rgba(255,255,255,0.5)" opacity={0.35} size={20} fade="right" />
        <div className="goal-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem' }}>
            <div style={{ width: 44, height: 44, borderRadius: 'var(--radius-md)', background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <DollarSign size={22} />
            </div>
            <div>
              <div className="goal-label">Salário / Renda Mensal — {MESES_NOMES[mes]}</div>
              {!editingRenda ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span className="goal-value">
                    {renda > 0 ? mask(formatCurrency(renda)) : 'Não definido'}
                  </span>
                  <button
                    id="btn-editar-salario"
                    className="btn btn-ghost btn-icon btn-sm"
                    onClick={() => setEditingRenda(true)}
                    title="Definir Salário"
                  >
                    <Edit3 size={14} />
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
                  <input
                    id="input-salario-dash"
                    type="number"
                    step="0.01"
                    className="form-input"
                    style={{ width: 140, padding: '0.3rem 0.5rem', fontSize: '0.9rem' }}
                    placeholder="0,00"
                    value={rendaInput}
                    onChange={e => setRendaInput(e.target.value)}
                    autoFocus
                  />
                  <button className="btn btn-primary btn-sm" onClick={saveRenda}>
                    <Save size={14} /> Salvar
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setEditingRenda(false)}>
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div className="goal-label">{hidden || sobraAtual >= 0 ? 'Sobra estimada' : 'Orçamento excedido'}</div>
            <div className={`goal-value ${hidden ? '' : sobraAtual >= 0 ? 'is-good' : 'is-bad'}`}>
              {renda > 0 ? mask(formatCurrency(sobraAtual)) : '—'}
            </div>
          </div>
        </div>

        {renda > 0 && (
          <div>
            <div className="goal-pct-row">
              <div>
                <div className="goal-label" style={{ marginBottom: '0.25rem' }}>Comprometido do salário</div>
                <span className={`goal-pct ${pctGasto > 100 ? 'is-over' : ''}`}>{maskPct(`${pctGasto.toFixed(1)}%`)}</span>
              </div>
              <div className="goal-target">
                Gasto: {mask(formatCurrency(totalAtual))}<br />
                de {mask(formatCurrency(renda))}
              </div>
            </div>
            <div className="goal-bar">
              <div
                className={`goal-bar-fill ${pctGasto > 100 ? 'is-over' : pctGasto > 90 ? 'is-warn' : ''}`}
                style={{ width: `${pctBarra}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Cards de Métricas e Comparativo Direto Mês a Mês */}
      {(() => {
        const dGasto = pctDelta(totalAtual, totalAnterior)
        const dPago = pctDelta(totalPagoAtual, totalPagoAnterior)
        const dPend = pctDelta(totalAguardandoAtual, totalAguardandoAnterior)
        return (
          <div className="kpi-grid">
            <div className={`kpi-card reveal ${tomKpi(dGasto, false)}`} style={{ '--reveal-i': 1, '--kpi-accent': 'var(--color-primary)', '--kpi-icon-bg': 'var(--color-primary-muted)' } as React.CSSProperties}>
              <div className="kpi-head">
                <span className="kpi-label">Gastos {MESES_NOMES[mes]}</span>
                <span className="kpi-icon"><Wallet size={17} /></span>
              </div>
              <div className="kpi-row">
                <span className="kpi-value">{mask(formatCurrency(totalAtual))}</span>
                <DeltaBadge delta={dGasto} bomQuandoSobe={false} />
              </div>
              <div className="kpi-sub">
                {totalAnterior > 0
                  ? `${diffTotal > 0 ? '+' : ''}${mask(formatCurrency(diffTotal))} vs ${MESES_NOMES[prevMes]}`
                  : 'Sem dados do mês anterior'}
              </div>
            </div>

            <div className={`kpi-card reveal ${tomKpi(dPago, true)}`} style={{ '--reveal-i': 2, '--kpi-accent': 'var(--color-status-pago)', '--kpi-icon-bg': 'var(--color-status-pago-bg)' } as React.CSSProperties}>
              <div className="kpi-head">
                <span className="kpi-label">Já quitado</span>
                <span className="kpi-icon"><CheckCircle size={17} /></span>
              </div>
              <div className="kpi-row">
                <span className="kpi-value">{mask(formatCurrency(totalPagoAtual))}</span>
                <DeltaBadge delta={dPago} bomQuandoSobe={true} />
              </div>
              <div className="kpi-sub">
                {totalAtual > 0 ? `${maskPct(`${((totalPagoAtual / totalAtual) * 100).toFixed(0)}%`)} das contas do mês` : '—'}
              </div>
            </div>

            <div className={`kpi-card reveal ${tomKpi(dPend, false)}`} style={{ '--reveal-i': 3, '--kpi-accent': 'var(--color-status-aguardando)', '--kpi-icon-bg': 'var(--color-status-aguardando-bg)' } as React.CSSProperties}>
              <div className="kpi-head">
                <span className="kpi-label">A pagar</span>
                <span className="kpi-icon"><Clock size={17} /></span>
              </div>
              <div className="kpi-row">
                <span className="kpi-value">{mask(formatCurrency(totalAguardandoAtual))}</span>
                <DeltaBadge delta={dPend} bomQuandoSobe={false} />
              </div>
              <div className="kpi-sub">Falta pagar em {MESES_NOMES[mes]}</div>
            </div>

            <div className={`kpi-card reveal ${freelas.total > 0 ? 'kpi-good' : 'kpi-neutral'}`} style={{ '--reveal-i': 4, '--kpi-accent': 'var(--color-status-pago)', '--kpi-icon-bg': 'var(--color-status-pago-bg)' } as React.CSSProperties}>
              <div className="kpi-head">
                <span className="kpi-label">Total em freelas</span>
                <span className="kpi-icon"><Briefcase size={17} /></span>
              </div>
              <div className="kpi-row">
                <span className="kpi-value">{mask(formatCurrency(freelas.total))}</span>
                {freelas.qtdPendente > 0 && (
                  <span className="kpi-delta kpi-delta-neutral">{freelas.qtdPendente} a receber</span>
                )}
              </div>
              <div className="kpi-sub">
                {freelas.qtd > 0
                  ? `${freelas.qtd} recebido${freelas.qtd > 1 ? 's' : ''} em ${MESES_NOMES[mes]}`
                  : `Nenhum recebido em ${MESES_NOMES[mes]}`}
                {freelas.qtdPendente > 0 && (
                  <span style={{ color: 'var(--color-status-aguardando)' }}>
                    {' · '}{mask(formatCurrency(freelas.pendente))} pendente{freelas.qtdPendente > 1 ? 's' : ''}
                  </span>
                )}
              </div>
            </div>
          </div>
        )
      })()}

      {comCartao && (
        <FaturaDashboard
          compras={todos.filter(l => l.origem === 'cartao')} categorias={categorias}
          nomeMes={MESES_NOMES[mes]} mes={mes} ano={ano} mask={mask} maskTexto={maskTexto} aoMudar={loadData}
        />
      )}

      {/* Gráficos em Linha */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
        {/* Gráfico 1: Categorias */}
        <div className="card card-p">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <Sparkles size={16} style={{ color: 'var(--color-primary)' }} />
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--color-text)' }}>Distribuição por Categoria em {MESES_NOMES[mes]}</h3>
          </div>
          {pieData.length === 0 ? (
            <div className="empty-state" style={{ padding: '2rem' }}>
              <div className="empty-state-icon">📊</div>
              <div className="empty-state-title">Sem lançamentos em {MESES_NOMES[mes]}</div>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={230}>
              <PieChart>
                <Pie data={pieData} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={4} dataKey="value">
                  {pieData.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v: any) => mask(formatCurrency(Number(v || 0)))}
                  contentStyle={{
                    background: 'var(--color-bg-card)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.8rem',
                    color: 'var(--color-text)',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Gráfico 2: Evolução dos 6 Meses */}
        <div className="card card-p">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <TrendingUp size={16} style={{ color: 'var(--color-primary)' }} />
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--color-text)' }}>Histórico dos Últimos 6 Meses</h3>
          </div>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={last6}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
              <XAxis dataKey="mes" stroke="var(--color-text-muted)" fontSize={12} />
              <YAxis stroke="var(--color-text-muted)" fontSize={12} tickFormatter={v => hidden ? '••' : `R$${(v/1000).toFixed(0)}k`} />
              <Tooltip
                formatter={(v: any) => mask(formatCurrency(Number(v || 0)))}
                contentStyle={{
                  background: 'var(--color-bg-card)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '0.8rem',
                  color: 'var(--color-text)',
                }}
              />
              <Bar dataKey="total" fill="var(--color-primary)" radius={[6, 6, 0, 0]} name="Total Gasto" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Tabela de Comparação Detalhada Categoria por Categoria (Mês Atual vs Mês Anterior) */}
      <div className="card card-p" style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Layers size={18} style={{ color: 'var(--color-primary)' }} />
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--color-text)' }}>
              Comparativo Detalhado de Categorias: {MESES_NOMES[prevMes]} vs {MESES_NOMES[mes]}
            </h3>
          </div>
          <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
            Variação positiva = Economia 🟢 | Variação negativa = Aumento 🔴
          </span>
        </div>

        {catComparisonList.length === 0 ? (
          <div className="empty-state" style={{ padding: '2rem' }}>
            <div className="empty-state-title">Nenhum dado comparativo disponível para estes meses</div>
          </div>
        ) : (
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th style={{ textAlign: 'right' }}>{MESES_NOMES[prevMes]}</th>
                  <th style={{ textAlign: 'right' }}>{MESES_NOMES[mes]}</th>
                  <th style={{ textAlign: 'right' }}>Diferença (R$)</th>
                  <th style={{ textAlign: 'right' }}>Variação (%)</th>
                </tr>
              </thead>
              <tbody>
                {catComparisonList.map(cat => {
                  const catEconomizou = cat.diff < 0
                  const catAumentou = cat.diff > 0
                  return (
                    <tr key={cat.id}>
                      <td style={{ fontWeight: 600, fontSize: '0.875rem' }}>
                        {cat.icone} {cat.name}
                      </td>
                      <td style={{ textAlign: 'right', color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
                        {mask(formatCurrency(cat.valAnterior))}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, fontSize: '0.875rem' }}>
                        {mask(formatCurrency(cat.valAtual))}
                      </td>
                      <td
                        style={{
                          textAlign: 'right',
                          fontWeight: 700,
                          fontSize: '0.85rem',
                          color: catEconomizou ? 'var(--color-status-pago)' : catAumentou ? 'var(--color-status-aguardando)' : 'var(--color-text-muted)',
                        }}
                      >
                        {cat.diff === 0 ? '—' : `${catAumentou ? '+' : ''}${mask(formatCurrency(cat.diff))}`}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.2rem',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '0.2rem 0.5rem',
                            borderRadius: 'var(--radius-sm)',
                            background: catEconomizou ? 'rgba(31, 138, 91, 0.15)' : catAumentou ? 'rgba(184, 58, 58, 0.15)' : 'var(--color-border)',
                            color: catEconomizou ? 'var(--success)' : catAumentou ? 'var(--danger)' : 'var(--color-text-muted)',
                          }}
                        >
                          {catEconomizou ? <ArrowDownRight size={12} /> : catAumentou ? <ArrowUpRight size={12} /> : null}
                          {cat.valAnterior === 0 && cat.valAtual > 0 ? 'Novo' : maskPct(`${cat.diff > 0 ? '+' : ''}${cat.pctChange.toFixed(0)}%`)}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppLayout>
  )
}
