'use client'
import { useEffect, useState, type FormEvent } from 'react'
import { Check, Copy, Film, PackageCheck, Plus, Target } from 'lucide-react'
import AppLayout from '@/components/layout/AppLayout'
import { NavMes } from '@/components/organizacao/CalendarioMes'
import { CampoProjeto, Carregando, Janela, Rodape, Toast } from '@/components/organizacao/pecas'
import { useOrganizacao, type Organizacao } from '@/components/organizacao/useOrganizacao'
import { useHideValues } from '@/contexts/HideValuesContext'
import { supabase } from '@/lib/supabase'
import { MESES, hojeDia, type Projeto } from '@/lib/organizacao'
import { FORMATOS, nomeFormato, resumoEntregas, type Entrega } from '@/lib/trabalho'

// O mes e o cliente escolhidos continuam ao sair e voltar para a tela;
// fechou o app, volta para o mes atual.
const CHAVE = 'mylife-entregas'
function selecaoSalva(): { mes: string; projeto: string } {
  try {
    const s = JSON.parse(sessionStorage.getItem(CHAVE) ?? '')
    if (/^\d{4}-\d{2}$/.test(s.mes) && typeof s.projeto === 'string') return s
  } catch {}
  return { mes: hojeDia().slice(0, 7), projeto: '' }
}

export default function EntregasPage() {
  const { maskTexto, maskPct } = useHideValues()
  const org = useOrganizacao(['entregas'])
  const [{ mes, projeto }, setSelecao] = useState(selecaoSalva)
  const [titulo, setTitulo] = useState('')
  const [formato, setFormato] = useState('outro')
  const [aberta, setAberta] = useState<Entrega | null>(null)
  const [meta, setMeta] = useState<Projeto | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => { try { sessionStorage.setItem(CHAVE, JSON.stringify({ mes, projeto })) } catch {} }, [mes, projeto])

  if (!org.liberado) return null

  const [ano, numeroMes] = mes.split('-').map(Number)
  const nomeMes = MESES[numeroMes - 1]
  const cliente = org.projetoDe(projeto || null)
  const lista = org.entregas.filter(e => e.ano === ano && e.mes === numeroMes && (!projeto || e.projeto_id === projeto))
  const feitas = lista.filter(e => e.concluido).length
  const total = cliente ? cliente.meta_videos_mensal : lista.length
  const pct = total > 0 ? Math.min(100, Math.round((feitas / total) * 100)) : 0
  // cliente arquivado aparece se tiver entrega no mes, para o historico nao sumir
  const clientes = org.projetos.filter(p => p.ativo || p.id === projeto || org.entregas.some(e => e.projeto_id === p.id && e.ano === ano && e.mes === numeroMes))

  async function adicionar(e: FormEvent) {
    e.preventDefault()
    if (!titulo.trim() || salvando) return
    setSalvando(true)
    if (await org.gravar(supabase.rpc('salvar_entrega', { titulo: titulo.trim(), formato, projeto_id: projeto || null, concluido: false, mes: numeroMes, ano }), 'Entrega adicionada.')) setTitulo('')
    setSalvando(false)
  }

  function marcar(e: Entrega) {
    org.mexer('entregas', e.id, { concluido: !e.concluido })
    org.gravar(supabase.from('entregas_mensais').update({ concluido: !e.concluido }).eq('id', e.id))
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(resumoEntregas(lista, `${nomeMes}/${ano}`, cliente?.nome ?? 'Todos os clientes', total))
      org.avisar('Resumo copiado. É só colar no WhatsApp.')
    } catch { org.avisar('O navegador não deixou copiar.', 'error') }
  }

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Entregas</h1>
          <p className="page-subtitle">{nomeMes} de {ano}</p>
        </div>
        <div className="org-acoes">
          <NavMes mes={mes} atual={org.hoje.slice(0, 7)} rotulo="Este mês" irPara={m => setSelecao(s => ({ ...s, mes: m }))} />
          <button className="btn btn-secondary" onClick={copiar} disabled={lista.length === 0}><Copy size={16} /> Copiar resumo</button>
        </div>
      </div>

      <div className="nb-chips org-chips">
        <button type="button" className={projeto ? '' : 'is-ativa'} aria-pressed={!projeto} onClick={() => setSelecao(s => ({ ...s, projeto: '' }))}>Todos</button>
        {clientes.map(p => (
          <button key={p.id} type="button" className={projeto === p.id ? 'is-ativa' : ''} aria-pressed={projeto === p.id} onClick={() => setSelecao(s => ({ ...s, projeto: p.id }))}>
            <i className="org-cor" style={{ background: p.cor }} />{maskTexto(p.nome)}
          </button>
        ))}
      </div>

      {org.carregando ? <Carregando /> : (
        <>
          <section className="nb-card entregas-topo">
            <div className="entregas-numero"><b>{feitas}</b> de {total} {cliente ? 'da meta do mês' : total === 1 ? 'entrega feita' : 'entregas feitas'}</div>
            {cliente && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMeta(cliente)}><Target size={15} /> Mudar meta</button>}
            <div className="progress-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso do mês"><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
            <small>{maskPct(`${pct}%`)}</small>
          </section>

          <form className="captura" onSubmit={adicionar}>
            <div className="captura-linha">
              <input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder={`Nova entrega em ${nomeMes.toLowerCase()}`} aria-label="Nome da entrega" autoComplete="off" enterKeyHint="done" />
              <select value={formato} onChange={e => setFormato(e.target.value)} aria-label="Formato">{FORMATOS.map(f => <option key={f.valor} value={f.valor}>{f.nome}</option>)}</select>
              <button type="submit" className="btn btn-primary btn-icon" disabled={!titulo.trim() || salvando} aria-label="Adicionar entrega"><Plus size={18} /></button>
            </div>
          </form>

          {lista.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon"><PackageCheck size={44} strokeWidth={1.25} /></div>
              <div className="empty-state-title">Nada em {nomeMes.toLowerCase()} ainda</div>
              <div className="empty-state-text">Vídeo que chega em Enviado no Pipeline aparece aqui sozinho.</div>
            </div>
          ) : (
            <div className="nb-card">
              {lista.map(e => {
                const p = org.projetoDe(e.projeto_id)
                return (
                  <div key={e.id} className="tarefa">
                    <button type="button" className="tarefa-check" onClick={() => marcar(e)} aria-pressed={e.concluido} aria-label={e.concluido ? 'Desmarcar entrega' : 'Marcar como entregue'}><i><Check size={13} strokeWidth={3} /></i></button>
                    <button type="button" className="tarefa-corpo" onClick={() => setAberta(e)}>
                      <b>{maskTexto(e.titulo)}</b>
                      <small>
                        <span>{nomeFormato(e.formato)}</span>
                        {!projeto && p && <span><i className="org-cor" style={{ background: p.cor }} />{maskTexto(p.nome)}</span>}
                        {e.video_id && <span><Film size={12} />Pipeline</span>}
                      </small>
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      {aberta && <ModalEntrega org={org} entrega={aberta} aoFechar={() => setAberta(null)} />}
      {meta && <ModalMeta org={org} projeto={meta} aoFechar={() => setMeta(null)} />}
      <Toast toast={org.toast} />
    </AppLayout>
  )
}

function ModalEntrega({ org, entrega, aoFechar }: { org: Organizacao; entrega: Entrega; aoFechar: () => void }) {
  const { maskTexto } = useHideValues()
  const [f, setF] = useState({ titulo: entrega.titulo, formato: entrega.formato, projeto_id: entrega.projeto_id ?? '', mes: `${entrega.ano}-${String(entrega.mes).padStart(2, '0')}` })
  const [salvando, setSalvando] = useState(false)
  const mudar = (parte: Partial<typeof f>) => setF(a => ({ ...a, ...parte }))
  const pode = !!f.titulo.trim() && /^\d{4}-\d{2}$/.test(f.mes)

  async function salvar() {
    if (!pode || salvando) return
    setSalvando(true)
    const [ano, mes] = f.mes.split('-').map(Number)
    const certo = await org.gravar(supabase.rpc('salvar_entrega', { id: entrega.id, titulo: f.titulo.trim(), formato: f.formato, projeto_id: f.projeto_id || null, mes, ano }), 'Entrega atualizada.')
    setSalvando(false)
    if (certo) aoFechar()
  }

  async function excluir() {
    if (!confirm(`Excluir “${maskTexto(entrega.titulo)}” das entregas? Não dá para desfazer.${entrega.video_id ? ' O vídeo continua no Pipeline.' : ''}`)) return
    if (await org.gravar(supabase.from('entregas_mensais').delete().eq('id', entrega.id), 'Entrega excluída.')) aoFechar()
  }

  return (
    <Janela titulo="Editar entrega" aoFechar={aoFechar} aoEnviar={salvar} rodape={<Rodape aoExcluir={excluir} aoFechar={aoFechar} salvando={salvando} podeSalvar={pode} />}>
      {entrega.video_id && <p className="org-nota"><Film size={14} /> Veio do Pipeline. Nome, formato e cliente mudam no vídeo também.</p>}
      <label className="form-group"><span className="form-label">Entrega</span><input className="form-input" value={f.titulo} onChange={e => mudar({ titulo: e.target.value })} /></label>
      <div className="form-grid form-grid-2 org-par">
        <label className="form-group"><span className="form-label">Formato</span><select className="form-select" value={f.formato} onChange={e => mudar({ formato: e.target.value })}>{FORMATOS.map(x => <option key={x.valor} value={x.valor}>{x.nome}</option>)}</select></label>
        <label className="form-group"><span className="form-label">Mês</span><input type="month" className="form-input" value={f.mes} onChange={e => mudar({ mes: e.target.value })} placeholder="2026-12" /></label>
      </div>
      <CampoProjeto org={org} valor={f.projeto_id} mudar={projeto_id => mudar({ projeto_id })} />
    </Janela>
  )
}

function ModalMeta({ org, projeto, aoFechar }: { org: Organizacao; projeto: Projeto; aoFechar: () => void }) {
  const { maskTexto } = useHideValues()
  const [valor, setValor] = useState(String(projeto.meta_videos_mensal))
  const [salvando, setSalvando] = useState(false)
  const n = Number(valor)
  const pode = Number.isInteger(n) && n >= 1 && n <= 500

  async function salvar() {
    if (!pode || salvando) return
    setSalvando(true)
    const certo = await org.gravar(supabase.from('projetos').update({ meta_videos_mensal: n }).eq('id', projeto.id), 'Meta atualizada.')
    setSalvando(false)
    if (certo) aoFechar()
  }

  return (
    <Janela titulo="Meta do cliente" aoFechar={aoFechar} aoEnviar={salvar} rodape={<Rodape aoFechar={aoFechar} salvando={salvando} podeSalvar={pode} />}>
      <label className="form-group"><span className="form-label">Vídeos por mês para {maskTexto(projeto.nome)}</span><input className="form-input" type="number" inputMode="numeric" min={1} max={500} value={valor} onChange={e => setValor(e.target.value)} autoFocus /></label>
    </Janela>
  )
}
