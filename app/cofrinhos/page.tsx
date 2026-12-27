'use client'
import { useState, useEffect } from 'react'
import AppLayout from '@/components/layout/AppLayout'
import { useAuth } from '@/contexts/AuthContext'
import { useHideValues } from '@/contexts/HideValuesContext'
import { useTheme } from '@/contexts/ThemeContext'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { formatCurrency, formatMonth, corLegivel, parseDataLocal } from '@/lib/utils'
import { Plus, Trash2, Pencil, TrendingUp, Clock, Target, Calendar } from 'lucide-react'
import type { Cofrinho, AporteCofrinho } from '@/lib/database.types'

export default function CofrinhosPage() {
  const { user, loading } = useAuth()
  const { mask, maskTexto, maskPct } = useHideValues()
  const { theme } = useTheme()
  const router = useRouter()
  const [cofrinhos, setCofrinhos] = useState<Cofrinho[]>([])
  const [showModal, setShowModal] = useState(false)
  const [showAporteModal, setShowAporteModal] = useState(false)
  const [selectedCofrinho, setSelectedCofrinho] = useState<Cofrinho | null>(null)
  const [aportes, setAportes] = useState<AporteCofrinho[]>([])
  const [aportesPorCofrinho, setAportesPorCofrinho] = useState<Record<string, AporteCofrinho[]>>({})
  const [editId, setEditId] = useState<string | null>(null)
  const [nome, setNome] = useState('')
  const [valorAlvo, setValorAlvo] = useState('')
  const [dataFim, setDataFim] = useState('')
  const [icone, setIcone] = useState('🏆')
  const [cor, setCor] = useState('#0A1F3B')
  const [descricao, setDescricao] = useState('')
  const [aporteValor, setAporteValor] = useState('')
  const [aporteObs, setAporteObs] = useState('')
  const [aporteDono, setAporteDono] = useState<'eu' | 'esposa'>('eu')
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)

  const ICONES = ['🏆','✈️','🏠','🚗','📱','💻','🎓','💍','🐣','🏖️','🛍️','💰','🎯','🏋️','🎪']
  const CORES = ['#0A1F3B','#1E3A5F','#335379','#5E7B9E','#1F8A5B','#3FA37A','#B85C5C','#8C7B9E']

  useEffect(() => {
    if (!loading && !user) router.push('/login')
  }, [user, loading, router])

  useEffect(() => {
    if (user) loadCofrinhos()
  }, [user])

  function resetForm() {
    setEditId(null)
    setNome('')
    setValorAlvo('')
    setDataFim('')
    setIcone('🏆')
    setCor('#0A1F3B')
    setDescricao('')
  }

  async function loadCofrinhos() {
    const { data } = await supabase.from('cofrinhos').select('*').order('created_at')
    setCofrinhos(data || [])
    loadTodosAportes()
  }

  // Cada card precisa dos proprios aportes para estimar o ritmo. Sem isso,
  // todos mostravam o ritmo do ultimo cofrinho aberto no modal.
  async function loadTodosAportes() {
    const { data } = await supabase
      .from('aportes_cofrinhos')
      .select('*')
      .order('data', { ascending: false })
    const porCofrinho: Record<string, AporteCofrinho[]> = {}
    for (const a of data || []) {
      (porCofrinho[a.cofrinho_id] ||= []).push(a)
    }
    setAportesPorCofrinho(porCofrinho)
  }

  async function loadAportes(cofrinhoId: string) {
    const { data } = await supabase.from('aportes_cofrinhos').select('*').eq('cofrinho_id', cofrinhoId).order('data', { ascending: false })
    setAportes(data || [])
  }

  function openNew() {
    resetForm()
    setShowModal(true)
  }

  function openEdit(c: Cofrinho) {
    setEditId(c.id)
    setNome(c.nome)
    setValorAlvo(String(c.valor_alvo))
    setDataFim(c.data_fim || '')
    setIcone(c.icone || '🏆')
    setCor(c.cor || '#0A1F3B')
    setDescricao(c.descricao || '')
    setShowModal(true)
  }

  async function handleSave() {
    if (!nome || !valorAlvo) return
    setSaving(true)
    const { error } = await supabase.rpc('salvar_cofrinho', {
      p_id: editId,
      p_nome: nome,
      p_icone: icone,
      p_cor: cor,
      p_valor_alvo: parseFloat(valorAlvo),
      p_data_fim: dataFim || null,
      p_descricao: descricao || null,
    })
    setSaving(false)
    if (error) {
      console.error('Erro ao salvar cofrinho:', error)
      showToast('Erro: ' + (error?.message || 'desconhecido'), 'error')
      return
    }
    showToast(editId ? 'Cofrinho atualizado!' : 'Cofrinho criado!', 'success')
    setShowModal(false)
    resetForm()
    loadCofrinhos()
  }

  async function saveAporte() {
    if (!selectedCofrinho || !aporteValor) return
    setSaving(true)
    const valor = parseFloat(aporteValor)
    const res = await supabase.from('aportes_cofrinhos').insert({
      cofrinho_id: selectedCofrinho.id,
      user_id: user!.id,
      dono: aporteDono,
      valor,
      observacao: aporteObs || null,
      data: new Date().toISOString().split('T')[0],
    })
    if (res.error) {
      console.error('Erro ao salvar aporte:', res.error)
      showToast('Erro ao registrar aporte!', 'error')
      setSaving(false)
      return
    }
    await supabase.from('cofrinhos').update({ valor_atual: selectedCofrinho.valor_atual + valor }).eq('id', selectedCofrinho.id)
    showToast('Aporte registrado! 💰', 'success')
    setShowAporteModal(false)
    setAporteValor('')
    setAporteObs('')
    setAporteDono('eu')
    loadCofrinhos()
    setSaving(false)
  }

  async function deleteCofrinho(id: string) {
    if (!confirm('Remover este cofrinho e todos os aportes?')) return
    await supabase.from('cofrinhos').delete().eq('id', id)
    showToast('Cofrinho removido.', 'success')
    loadCofrinhos()
  }

  function openAporte(c: Cofrinho) {
    setSelectedCofrinho(c)
    loadAportes(c.id)
    setAporteValor('')
    setAporteObs('')
    setAporteDono((user?.dono as 'eu' | 'esposa') || 'eu')
    setShowAporteModal(true)
  }

  // Quanto ainda falta guardar, e em quantos meses. Recalculado a cada
  // render a partir da data de hoje e do valor ja guardado, entao o valor
  // mensal se ajusta sozinho conforme os meses passam e os aportes entram.
  function calcPlano(c: Cofrinho) {
    const restante = Math.max(c.valor_alvo - c.valor_atual, 0)
    if (restante <= 0) return { restante: 0, meses: 0, porMes: 0, atrasado: false }
    if (!c.data_fim) return { restante, meses: 0, porMes: 0, atrasado: false }

    const hoje = new Date()
    const fim = parseDataLocal(c.data_fim)
    if (fim <= hoje) return { restante, meses: 0, porMes: 0, atrasado: true }

    const meses = Math.max(
      Math.ceil((fim.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24 * 30.44)),
      1
    )
    return { restante, meses, porMes: restante / meses, atrasado: false }
  }

  function estimarTempo(c: Cofrinho): string {
    const doCofrinho = aportesPorCofrinho[c.id] || []
    if (doCofrinho.length === 0) return '—'
    const recentes = doCofrinho.slice(0, 6)
    const media = recentes.reduce((s, a) => s + Number(a.valor), 0) / recentes.length
    if (media <= 0) return '—'
    const restante = c.valor_alvo - c.valor_atual
    if (restante <= 0) return 'Meta atingida! 🎉'
    const meses = Math.ceil(restante / media)
    if (meses === 1) return '~1 mês'
    if (meses < 12) return `~${meses} meses`
    return `~${(meses / 12).toFixed(1)} anos`
  }

  function showToast(msg: string, type: string) {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3500)
  }

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Cofrinhos</h1>
          <p className="page-subtitle">Metas de economia do casal</p>
        </div>
        <button id="btn-novo-cofrinho" className="btn btn-primary" onClick={openNew}>
          <Plus size={16} />
          Novo Cofrinho
        </button>
      </div>

      {cofrinhos.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">🏺</div>
          <div className="empty-state-title">Nenhum cofrinho ainda</div>
          <div className="empty-state-text">Crie sua primeira meta de economia — viagem, reserva de emergência, reforma...</div>
          <button className="btn btn-primary" onClick={openNew}>
            <Plus size={16} />
            Criar cofrinho
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.25rem' }}>
          {cofrinhos.map(c => {
            const pct = c.valor_alvo > 0 ? Math.min((c.valor_atual / c.valor_alvo) * 100, 100) : 0
            const concluido = c.valor_atual >= c.valor_alvo
            const plano = calcPlano(c)
            const agora = new Date()
            const corTexto = corLegivel(c.cor, theme)
            return (
              <div key={c.id} className="cofrinho-card">
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{ width: 48, height: 48, borderRadius: 'var(--radius-md)', background: `${c.cor || '#0A1F3B'}20`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem' }}>
                      {c.icone}
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-text)' }}>{maskTexto(c.nome)}</div>
                      {concluido && <span style={{ fontSize: '0.7rem', background: 'var(--color-status-pago-bg)', color: 'var(--color-status-pago)', padding: '0.15rem 0.4rem', borderRadius: 'var(--radius-sm)', fontWeight: 600 }}>✅ Meta atingida!</span>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.25rem' }}>
                    <button className="btn btn-icon btn-ghost btn-sm" style={{ width: 28, height: 28 }} onClick={() => openEdit(c)}>
                      <Pencil size={12} />
                    </button>
                    <button className="btn btn-icon btn-danger btn-sm" style={{ width: 28, height: 28 }} onClick={() => deleteCofrinho(c.id)}>
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                <div style={{ marginBottom: '0.625rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.375rem', fontSize: '0.875rem' }}>
                    <span style={{ color: 'var(--color-text-secondary)' }}>Progresso</span>
                    <span style={{ fontWeight: 700, color: corTexto }}>{maskPct(`${pct.toFixed(1)}%`)}</span>
                  </div>
                  <div className="progress-bar" style={{ height: 10 }}>
                    <div className="progress-fill" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${corTexto}, ${corTexto}cc)` }} />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '0.875rem' }}>
                  <div>
                    <div className="summary-card-label" style={{ marginBottom: '0.15rem' }}>Guardado</div>
                    <div style={{ fontSize: '1.125rem', fontWeight: 600, color: corTexto, fontVariantNumeric: 'tabular-nums' }}>{mask(formatCurrency(c.valor_atual))}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="summary-card-label" style={{ marginBottom: '0.15rem' }}>Meta</div>
                    <div style={{ fontSize: '1.125rem', fontWeight: 600, color: 'var(--color-text)', fontVariantNumeric: 'tabular-nums' }}>{mask(formatCurrency(c.valor_alvo))}</div>
                  </div>
                </div>

                {plano.restante > 0 && (
                  <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
                    padding: '0.5rem 0.75rem', marginBottom: '0.625rem',
                    background: 'var(--color-bg)', borderRadius: 'var(--radius-sm)',
                  }}>
                    <span style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>Falta guardar</span>
                    <span style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--color-text)', fontVariantNumeric: 'tabular-nums' }}>
                      {mask(formatCurrency(plano.restante))}
                    </span>
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem', marginBottom: '1rem' }}>
                  {c.data_fim && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.75rem', color: 'var(--color-text-muted)', padding: '0.35rem 0.6rem', background: 'var(--color-bg)', borderRadius: 'var(--radius-sm)' }}>
                      <Calendar size={12} />
                      até {parseDataLocal(c.data_fim).toLocaleDateString('pt-BR')}
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.75rem', color: 'var(--color-text-muted)', padding: '0.35rem 0.6rem', background: 'var(--color-bg)', borderRadius: 'var(--radius-sm)' }}>
                    <Clock size={12} />
                    Estimativa: {estimarTempo(c)}
                  </div>
                </div>

                {/* Quanto guardar por mes para bater a meta no prazo.
                    Recalculado a cada abertura da tela: conforme os meses
                    passam e os aportes entram, o valor se ajusta sozinho. */}
                {plano.restante > 0 && plano.porMes > 0 && (
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: '0.6rem',
                    padding: '0.7rem 0.85rem', marginBottom: '1rem',
                    background: 'var(--color-primary-muted)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                  }}>
                    <Target size={16} style={{ color: corTexto, flexShrink: 0 }} />
                    <div style={{ lineHeight: 1.3 }}>
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                        Guardar em {formatMonth(agora.getMonth() + 1, agora.getFullYear())}
                      </div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 600, color: corTexto, fontVariantNumeric: 'tabular-nums' }}>
                        {mask(formatCurrency(plano.porMes))}
                        <span style={{ fontSize: '0.75rem', fontWeight: 400, color: 'var(--color-text-muted)' }}>
                          {' '}· {plano.meses} {plano.meses === 1 ? 'mês restante' : 'meses restantes'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {plano.atrasado && (
                  <div style={{
                    padding: '0.7rem 0.85rem', marginBottom: '1rem',
                    background: 'var(--color-status-aguardando-bg)',
                    color: 'var(--color-status-aguardando-text)',
                    borderRadius: 'var(--radius-md)', fontSize: '0.78rem', fontWeight: 500,
                  }}>
                    Prazo vencido — faltam {mask(formatCurrency(plano.restante))} para a meta
                  </div>
                )}

                <button id={`btn-aportar-${c.id}`} className="btn btn-primary w-full btn-sm" onClick={() => openAporte(c)}>
                  <TrendingUp size={14} />
                  Fazer Aporte
                </button>
              </div>
            )
          })}
        </div>
      )}

      {showModal && (
        <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) { setShowModal(false); resetForm() } }}>
          <div className="modal">
            <div className="modal-header">
              <h2 className="modal-title">{editId ? 'Editar Cofrinho' : 'Novo Cofrinho'}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => { setShowModal(false); resetForm() }}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label">Nome da Meta *</label>
                <input className="form-input" placeholder="Ex: Viagem..." value={nome} onChange={e => setNome(e.target.value)} autoFocus />
              </div>
              <div className="form-group">
                <label className="form-label">Valor Alvo (R$) *</label>
                <input className="form-input" type="number" min="0" step="0.01" placeholder="0,00" value={valorAlvo} onChange={e => setValorAlvo(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Data Final</label>
                <input className="form-input" type="date" value={dataFim} onChange={e => setDataFim(e.target.value)} />
                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.25rem', display: 'block' }}>Com a data final, calculamos quanto guardar por mês</span>
              </div>
              <div className="form-group">
                <label className="form-label">Ícone</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
                  {ICONES.map(ic => (
                    <button key={ic} type="button" style={{ width: 40, height: 40, fontSize: '1.25rem', border: `2px solid ${icone === ic ? 'var(--color-primary)' : 'var(--color-border)'}`, borderRadius: 'var(--radius-sm)', background: icone === ic ? 'var(--color-primary-muted)' : 'transparent', cursor: 'pointer' }} onClick={() => setIcone(ic)}>
                      {ic}
                    </button>
                  ))}
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Cor</label>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {CORES.map(co => (
                    <button key={co} type="button" style={{ width: 28, height: 28, borderRadius: '50%', background: co, border: cor === co ? '3px solid var(--color-text)' : '2px solid transparent', outline: cor === co ? '2px solid var(--color-primary)' : 'none', cursor: 'pointer' }} onClick={() => setCor(co)} />
                  ))}
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Descrição (opcional)</label>
                <input className="form-input" placeholder="Detalhes da meta..." value={descricao} onChange={e => setDescricao(e.target.value)} />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => { setShowModal(false); resetForm() }}>Cancelar</button>
              <button id="btn-salvar-cofrinho" className="btn btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Salvando...' : editId ? 'Atualizar' : 'Criar Cofrinho'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAporteModal && selectedCofrinho && (
        <div className="modal-overlay" onClick={e => { if (e.target === e.currentTarget) setShowAporteModal(false) }}>
          <div className="modal">
            <div className="modal-header">
              <h2 className="modal-title">{selectedCofrinho.icone} Aportar em {maskTexto(selectedCofrinho.nome)}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setShowAporteModal(false)}>✕</button>
            </div>
            <div className="modal-body">
              <div style={{ background: 'var(--color-primary-muted)', borderRadius: 'var(--radius-md)', padding: '1rem', marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-primary)', fontWeight: 600 }}>Guardado até agora</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--color-primary)' }}>{mask(formatCurrency(selectedCofrinho.valor_atual))}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Meta total</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--color-text)' }}>{mask(formatCurrency(selectedCofrinho.valor_alvo))}</div>
                </div>
              </div>

              {selectedCofrinho.data_fim && (() => {
                const hoje = new Date()
                const fim = parseDataLocal(selectedCofrinho.data_fim)
                if (fim > hoje) {
                  const resto = selectedCofrinho.valor_alvo - selectedCofrinho.valor_atual
                  if (resto > 0) {
                    const meses = Math.ceil((fim.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24 * 30.44))
                    if (meses > 0) {
                      return (
                        <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                          <Calendar size={12} />
                          Meta até {parseDataLocal(selectedCofrinho.data_fim).toLocaleDateString('pt-BR')}
                          <span style={{ fontWeight: 700, color: selectedCofrinho.cor || 'var(--color-primary)' }}>· {mask(formatCurrency(resto / meses))}/mês</span>
                        </div>
                      )
                    }
                  }
                }
                return null
              })()}

              <div className="form-group">
                <label className="form-label">Quem está aportando?</label>
                <select className="form-select" value={aporteDono} onChange={e => setAporteDono(e.target.value as any)}>
                  <option value="eu">{user?.nome || 'Eu'}</option>
                  <option value="esposa">Esposa</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Valor (R$) *</label>
                <input className="form-input" type="number" min="0" step="0.01" placeholder="0,00" value={aporteValor} onChange={e => setAporteValor(e.target.value)} autoFocus />
              </div>
              <div className="form-group">
                <label className="form-label">Observação (opcional)</label>
                <input className="form-input" placeholder="Ex: Economia de julho..." value={aporteObs} onChange={e => setAporteObs(e.target.value)} />
              </div>

              {aportes.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>Últimos aportes</div>
                  {aportes.slice(0, 4).map(a => (
                    <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0', borderBottom: '1px solid var(--color-border)', fontSize: '0.8rem' }}>
                      <span style={{ color: 'var(--color-text-secondary)' }}>{a.dono === 'eu' ? user?.nome || 'Eu' : 'Esposa'} · {new Date(a.data).toLocaleDateString('pt-BR')}</span>
                      <span style={{ fontWeight: 700, color: 'var(--color-primary)' }}>+{mask(formatCurrency(Number(a.valor)))}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowAporteModal(false)}>Cancelar</button>
              <button id="btn-confirmar-aporte" className="btn btn-primary" onClick={saveAporte} disabled={saving}>{saving ? 'Registrando...' : 'Confirmar Aporte'}</button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast-container">
          <div className={`toast toast-${toast.type}`}>{toast.type === 'success' ? '✅' : '❌'} {toast.msg}</div>
        </div>
      )}
    </AppLayout>
  )
}
