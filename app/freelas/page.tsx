'use client'
import { useState, useEffect } from 'react'
import AppLayout from '@/components/layout/AppLayout'
import { useAuth } from '@/contexts/AuthContext'
import { useHideValues } from '@/contexts/HideValuesContext'
import { useMonth } from '@/contexts/MonthContext'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { formatCurrency, parseDataLocal } from '@/lib/utils'
import { Plus, Trash2, Pencil, CheckCircle2, CircleDashed, Briefcase, AlertCircle, CalendarClock, CopyPlus } from 'lucide-react'
import type { Freela } from '@/lib/database.types'

export default function FreelasPage() {
  const { user, loading } = useAuth()
  const { mask, maskTexto } = useHideValues()
  const { mes, ano, setMonth } = useMonth()
  const router = useRouter()
  const [freelas, setFreelas] = useState<Freela[]>([])
  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [nomeServico, setNomeServico] = useState('')
  const [valor, setValor] = useState('')
  const [recebido, setRecebido] = useState(false)
  const [dataPagamento, setDataPagamento] = useState('')
  const [saving, setSaving] = useState(false)
  const [duplicando, setDuplicando] = useState(false)
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)

  const [formMes, setFormMes] = useState(mes)
  const [formAno, setFormAno] = useState(ano)

  const MESES_NOMES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']

  useEffect(() => {
    if (!loading && !user) router.push('/login')
  }, [user, loading, router])

  useEffect(() => {
    if (user) loadFreelas()
  }, [user, mes, ano])

  async function loadFreelas() {
    const { data } = await supabase
      .from('freelas')
      .select('*')
      .eq('mes', mes)
      .eq('ano', ano)
      .order('created_at', { ascending: false })
    setFreelas(data || [])
  }

  function resetForm() {
    setEditId(null)
    setNomeServico('')
    setValor('')
    setRecebido(false)
    setDataPagamento('')
    setFormMes(mes)
    setFormAno(ano)
  }

  function openNew() {
    resetForm()
    setShowModal(true)
  }

  function openEdit(f: Freela) {
    setEditId(f.id)
    setNomeServico(f.nome_servico)
    setValor(String(f.valor))
    setRecebido(f.recebido)
    setDataPagamento(f.data_pagamento ?? '')
    setFormMes(f.mes)
    setFormAno(f.ano)
    setShowModal(true)
  }

  function showToast(msg: string, type: string) {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3000)
  }

  async function handleSave() {
    if (!nomeServico || !valor) return
    setSaving(true)

    if (editId) {
      const { error } = await supabase
        .from('freelas')
        .update({
          nome_servico: nomeServico,
          valor: parseFloat(valor),
          recebido,
          data_pagamento: dataPagamento || null,
          mes: formMes,
          ano: formAno,
        })
        .eq('id', editId)
      setSaving(false)
      if (error) { showToast('Erro: ' + error.message, 'error'); return }
      showToast('Freela atualizado!', 'success')
    } else {
      const { error } = await supabase
        .from('freelas')
        .insert({
          dono: user?.dono || 'eu',
          mes: formMes,
          ano: formAno,
          nome_servico: nomeServico,
          valor: parseFloat(valor),
          recebido,
          data_pagamento: dataPagamento || null,
        })
      setSaving(false)
      if (error) { showToast('Erro: ' + error.message, 'error'); return }
      showToast('Freela adicionado!', 'success')
    }

    setShowModal(false)
    resetForm()
    loadFreelas()
  }

  async function handleDelete(id: string) {
    if (!confirm('Remover este freela?')) return
    const { error } = await supabase.from('freelas').delete().eq('id', id)
    if (error) { showToast('Erro: ' + error.message, 'error'); return }
    showToast('Freela removido!', 'success')
    loadFreelas()
  }

  // Mesmo dia no mes seguinte; se o dia nao existir (31 -> fev), cai no
  // ultimo dia do mes.
  function mesSeguinte(iso: string): string {
    const d = parseDataLocal(iso)
    const alvo = new Date(d.getFullYear(), d.getMonth() + 1, 1)
    const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate()
    alvo.setDate(Math.min(d.getDate(), ultimo))
    const mm = String(alvo.getMonth() + 1).padStart(2, '0')
    const dd = String(alvo.getDate()).padStart(2, '0')
    return `${alvo.getFullYear()}-${mm}-${dd}`
  }

  // Copia os freelas do mes para o seguinte como pendentes. Pula os que ja
  // existem la com o mesmo nome, entao rodar duas vezes nao duplica.
  async function duplicarProximoMes() {
    if (freelas.length === 0) return
    const proxMes = mes === 12 ? 1 : mes + 1
    const proxAno = mes === 12 ? ano + 1 : ano

    const { data: jaExistem } = await supabase
      .from('freelas').select('nome_servico').eq('mes', proxMes).eq('ano', proxAno)
    const nomesExistentes = new Set<string>((jaExistem || []).map((f: any) => f.nome_servico.trim().toLowerCase()))

    const novos = freelas.filter(f => !nomesExistentes.has(f.nome_servico.trim().toLowerCase()))
    const pulados = freelas.length - novos.length

    if (novos.length === 0) {
      showToast(`Todos os ${freelas.length} já existem em ${MESES_NOMES[proxMes - 1]}.`, 'info')
      return
    }

    const msg = `Copiar ${novos.length} freela${novos.length > 1 ? 's' : ''} para ${MESES_NOMES[proxMes - 1]}/${proxAno} como pendente${novos.length > 1 ? 's' : ''}?`
      + (pulados > 0 ? `\n(${pulados} já existe${pulados > 1 ? 'm' : ''} lá e não será${pulados > 1 ? 'ão' : ''} repetido${pulados > 1 ? 's' : ''}.)` : '')
    if (!confirm(msg)) return

    setDuplicando(true)
    const { error } = await supabase.from('freelas').insert(novos.map(f => ({
      dono: f.dono,
      mes: proxMes,
      ano: proxAno,
      nome_servico: f.nome_servico,
      valor: f.valor,
      recebido: false,
      data_pagamento: f.data_pagamento ? mesSeguinte(f.data_pagamento) : null,
    })))
    setDuplicando(false)
    if (error) { showToast('Erro: ' + error.message, 'error'); return }

    showToast(`${novos.length} freela${novos.length > 1 ? 's' : ''} copiado${novos.length > 1 ? 's' : ''} para ${MESES_NOMES[proxMes - 1]}!`, 'success')
    setMonth(proxMes, proxAno)
  }

  async function toggleRecebido(f: Freela) {
    const { error } = await supabase
      .from('freelas')
      .update({ recebido: !f.recebido })
      .eq('id', f.id)
    if (!error) loadFreelas()
  }

  // Situacao de cobranca de cada freela, a partir da data prevista de
  // pagamento. `dias` e a distancia ate hoje (negativo = ja passou).
  type Situacao =
    | { tipo: 'recebido' }
    | { tipo: 'sem-data' }
    | { tipo: 'atrasado'; dias: number }
    | { tipo: 'vence'; dias: number }
    | { tipo: 'no-prazo'; dias: number }

  function situacao(f: Freela): Situacao {
    if (f.recebido) return { tipo: 'recebido' }
    if (!f.data_pagamento) return { tipo: 'sem-data' }
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0)
    const dias = Math.round((parseDataLocal(f.data_pagamento).getTime() - hoje.getTime()) / 86400000)
    if (dias < 0) return { tipo: 'atrasado', dias: -dias }
    if (dias <= 3) return { tipo: 'vence', dias }
    return { tipo: 'no-prazo', dias }
  }

  // Pendentes primeiro, do mais atrasado ao mais folgado; sem data por
  // ultimo entre os pendentes; recebidos no fim.
  const freelasOrdenados = [...freelas].sort((a, b) => {
    if (a.recebido !== b.recebido) return a.recebido ? 1 : -1
    if (a.recebido) return 0
    if (!a.data_pagamento && !b.data_pagamento) return 0
    if (!a.data_pagamento) return 1
    if (!b.data_pagamento) return -1
    return a.data_pagamento.localeCompare(b.data_pagamento)
  })

  const totalFreelas = freelas.reduce((s, f) => s + Number(f.valor), 0)
  const totalRecebido = freelas.filter(f => f.recebido).reduce((s, f) => s + Number(f.valor), 0)
  const totalPendente = totalFreelas - totalRecebido
  const atrasados = freelas.filter(f => situacao(f).tipo === 'atrasado')
  const totalAtrasado = atrasados.reduce((s, f) => s + Number(f.valor), 0)
  const vencendo = freelas.filter(f => situacao(f).tipo === 'vence')

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Freelas</h1>
          <p className="page-subtitle">Serviços extras do mês</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            id="btn-duplicar-freelas"
            className="btn btn-secondary"
            onClick={duplicarProximoMes}
            disabled={duplicando || freelas.length === 0}
            title="Copia os freelas deste mês para o próximo, como pendentes"
          >
            <CopyPlus size={16} /> {duplicando ? 'Copiando...' : 'Duplicar pro próximo mês'}
          </button>
          <button id="btn-novo-freela" className="btn btn-primary" onClick={openNew}>
            <Plus size={16} /> Novo Freela
          </button>
        </div>
      </div>

      <div className="summary-cards" style={{ marginBottom: '1.5rem' }}>
        <div className="summary-card" style={{ '--card-accent': 'var(--color-primary)' } as React.CSSProperties}>
          <div className="summary-card-label">Total em freelas</div>
          <div className="summary-card-value">{mask(formatCurrency(totalFreelas))}</div>
        </div>
        <div className="summary-card" style={{ '--card-accent': 'var(--success)' } as React.CSSProperties}>
          <div className="summary-card-label">Recebido</div>
          <div className="summary-card-value" style={{ color: 'var(--color-status-pago)' }}>{mask(formatCurrency(totalRecebido))}</div>
        </div>
        <div className="summary-card" style={{ '--card-accent': atrasados.length > 0 ? 'var(--danger)' : 'var(--coral)' } as React.CSSProperties}>
          <div className="summary-card-label">A receber</div>
          <div className="summary-card-value" style={{ color: totalPendente > 0 ? 'var(--color-status-aguardando)' : 'var(--color-text)' }}>{mask(formatCurrency(totalPendente))}</div>
          {atrasados.length > 0 ? (
            <div className="summary-card-sub" style={{ color: 'var(--danger)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <AlertCircle size={12} />
              {atrasados.length} atrasado{atrasados.length > 1 ? 's' : ''} · {mask(formatCurrency(totalAtrasado))} pra cobrar
            </div>
          ) : vencendo.length > 0 ? (
            <div className="summary-card-sub" style={{ color: 'var(--color-status-aguardando-text)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <CalendarClock size={12} />
              {vencendo.length} vence{vencendo.length > 1 ? 'm' : ''} nos próximos dias
            </div>
          ) : null}
        </div>
      </div>

      {freelas.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><Briefcase size={48} /></div>
          <div className="empty-state-title">Nenhum freela ainda</div>
          <div className="empty-state-text">Adicione serviços extras que você fez neste mês.</div>
          <button className="btn btn-primary" onClick={openNew}>
            <Plus size={16} /> Adicionar freela
          </button>
        </div>
      ) : (
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Serviço</th>
                <th>Valor</th>
                <th>Pagamento</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {freelasOrdenados.map(f => {
                const sit = situacao(f)
                const atrasado = sit.tipo === 'atrasado'
                const dataFmt = f.data_pagamento ? parseDataLocal(f.data_pagamento).toLocaleDateString('pt-BR') : null
                return (
                <tr key={f.id} className={f.recebido ? 'row-pago' : atrasado ? 'row-atrasado' : 'row-aguardando'}>
                  <td style={{ fontWeight: 600 }}>{maskTexto(f.nome_servico)}</td>
                  <td>{mask(formatCurrency(f.valor))}</td>
                  <td>
                    {!dataFmt ? (
                      <span style={{ color: 'var(--color-text-muted)' }}>—</span>
                    ) : sit.tipo === 'atrasado' ? (
                      <span style={{ color: 'var(--danger)', fontWeight: 600 }}>
                        {dataFmt}
                        <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 500 }}>
                          há {sit.dias} dia{sit.dias > 1 ? 's' : ''}
                        </span>
                      </span>
                    ) : sit.tipo === 'vence' ? (
                      <span style={{ color: 'var(--color-status-aguardando-text)', fontWeight: 600 }}>
                        {dataFmt}
                        <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 500 }}>
                          {sit.dias === 0 ? 'vence hoje' : sit.dias === 1 ? 'vence amanhã' : `em ${sit.dias} dias`}
                        </span>
                      </span>
                    ) : (
                      <span style={{ color: f.recebido ? 'var(--color-text-muted)' : 'var(--color-text)' }}>{dataFmt}</span>
                    )}
                  </td>
                  <td>
                    <button
                      className={`badge ${f.recebido ? 'badge-pago' : atrasado ? 'badge-atrasado' : 'badge-aguardando'}`}
                      onClick={() => toggleRecebido(f)}
                      style={{ cursor: 'pointer', border: 'none' }}
                      title={f.recebido ? 'Marcar como pendente' : 'Marcar como recebido'}
                    >
                      {f.recebido ? (
                        <><CheckCircle2 size={12} /> Recebido</>
                      ) : atrasado ? (
                        <><AlertCircle size={12} /> Atrasado</>
                      ) : (
                        <><CircleDashed size={12} /> Pendente</>
                      )}
                    </button>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button className="btn btn-ghost btn-icon" onClick={() => openEdit(f)} title="Editar">
                      <Pencil size={15} />
                    </button>
                    <button className="btn btn-ghost btn-icon" onClick={() => handleDelete(f.id)} title="Remover" style={{ color: 'var(--danger)' }}>
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{editId ? 'Editar freela' : 'Novo freela'}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setShowModal(false)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label">Nome do serviço</label>
                <input
                  className="form-input"
                  value={nomeServico}
                  onChange={e => setNomeServico(e.target.value)}
                  placeholder="Ex: Site para cliente, Consultoria..."
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label className="form-label">Valor (R$)</label>
                <input
                  className="form-input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={valor}
                  onChange={e => setValor(e.target.value)}
                  placeholder="0,00"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Previsão de pagamento</label>
                <input
                  className="form-input"
                  type="date"
                  value={dataPagamento}
                  onChange={e => setDataPagamento(e.target.value)}
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                  Quando o cliente combinou de pagar. Passou da data sem receber, o freela aparece como atrasado.
                </span>
              </div>
              <div className="form-grid form-grid-2">
                <div className="form-group">
                  <label className="form-label">Mês</label>
                  <select className="form-select" value={formMes} onChange={e => setFormMes(Number(e.target.value))}>
                    {MESES_NOMES.map((nome, i) => (
                      <option key={i} value={i + 1}>{nome}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Ano</label>
                  <input
                    className="form-input"
                    type="number"
                    value={formAno}
                    onChange={e => setFormAno(Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="form-group">
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={recebido}
                    onChange={e => setRecebido(e.target.checked)}
                    style={{ width: 18, height: 18, accentColor: 'var(--color-primary)' }}
                  />
                  <span className="form-label" style={{ margin: 0 }}>Já recebi esse valor</span>
                </label>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancelar</button>
              <button id="btn-salvar-freela" className="btn btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Salvando...' : editId ? 'Atualizar' : 'Adicionar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast-container">
          <div className={`toast toast-${toast.type}`}>{toast.msg}</div>
        </div>
      )}
    </AppLayout>
  )
}
