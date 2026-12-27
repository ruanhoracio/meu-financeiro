'use client'
import { useState, type FormEvent, type ReactNode } from 'react'
import { AlertCircle, CalendarDays, Check, ListTree, Plus, Repeat, Trash2, X } from 'lucide-react'
import { useHideValues } from '@/contexts/HideValuesContext'
import { supabase } from '@/lib/supabase'
import {
  PRIORIDADES, REPETICOES, comDia, distancia, fimPadrao, horaDe, rotuloDia, rotuloRepeticao, somarDias,
  type Evento, type Prioridade, type Tarefa,
} from '@/lib/organizacao'
import { diaDaTarefa, feita, type Organizacao } from './useOrganizacao'

export function Toast({ toast }: { toast: Organizacao['toast'] }) {
  if (!toast) return null
  return <div className="toast-container" role="status"><div className={`toast toast-${toast.type}`}>{toast.msg}</div></div>
}

export function Carregando() {
  return <div className="nb-carregando" aria-label="Carregando">{[0, 1, 2, 3].map(i => <div key={i} className="skeleton" />)}</div>
}

/** Janela dos formularios: Esc e o fundo fecham, Enter envia. */
export function Janela({ titulo, aoFechar, aoEnviar, rodape, larga, children }: {
  titulo: string; aoFechar: () => void; aoEnviar: () => void; rodape: ReactNode; larga?: boolean; children: ReactNode
}) {
  return (
    <div className="modal-overlay" onClick={aoFechar} onKeyDown={e => { if (e.key === 'Escape') aoFechar() }}>
      <form
        className={`modal ${larga ? 'modal-larga' : ''}`} role="dialog" aria-modal="true" aria-label={titulo}
        onClick={e => e.stopPropagation()}
        onSubmit={(e: FormEvent) => { e.preventDefault(); aoEnviar() }}
      >
        <div className="modal-header">
          <h2 className="modal-title">{titulo}</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={aoFechar} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        <div className="modal-footer">{rodape}</div>
      </form>
    </div>
  )
}

export function Rodape({ aoExcluir, aoFechar, salvando, podeSalvar = true }: {
  aoExcluir?: () => void; aoFechar: () => void; salvando: boolean; podeSalvar?: boolean
}) {
  return (
    <>
      {aoExcluir && (
        <button type="button" className="btn btn-ghost org-excluir" onClick={aoExcluir} disabled={salvando}><Trash2 size={15} /> Excluir</button>
      )}
      <button type="button" className="btn btn-secondary" onClick={aoFechar}>Cancelar</button>
      <button type="submit" className="btn btn-primary" disabled={salvando || !podeSalvar}>{salvando ? 'Salvando...' : 'Salvar'}</button>
    </>
  )
}

export function CampoProjeto({ org, valor, mudar }: { org: Organizacao; valor: string; mudar: (v: string) => void }) {
  const { maskTexto } = useHideValues()
  // um cliente arquivado continua aparecendo em quem ja era dele
  const lista = org.projetos.filter(p => p.ativo || p.id === valor)
  return (
    <label className="form-group">
      <span className="form-label">Cliente ou projeto</span>
      <select className="form-select" value={valor} onChange={e => mudar(e.target.value)}>
        <option value="">Nenhum</option>
        {lista.map(p => <option key={p.id} value={p.id}>{maskTexto(p.nome)}</option>)}
      </select>
    </label>
  )
}

// ---- tarefa ----

export function LinhaTarefa({ org, tarefa: t, aoAbrir }: { org: Organizacao; tarefa: Tarefa; aoAbrir: (t: Tarefa) => void }) {
  const { maskTexto } = useHideValues()
  const concluida = feita(t)
  const projeto = org.projetoDe(t.projeto_id)
  const subs = org.tarefas.filter(x => x.parent_id === t.id)
  const atraso = concluida ? 0 : distancia(diaDaTarefa(t, org.hoje), org.hoje)
  const hora = horaDe(t.prazo)
  return (
    <div className={`tarefa ${concluida ? 'is-feita' : ''}`}>
      <button
        type="button" className={`tarefa-check is-${t.prioridade}`} onClick={() => org.concluir(t)}
        aria-label={concluida ? 'Reabrir tarefa' : t.recorrencia ? 'Concluir e ir para a próxima data' : 'Concluir tarefa'} aria-pressed={concluida}
      >
        <i><Check size={13} strokeWidth={3} /></i>
      </button>
      <button type="button" className="tarefa-corpo" onClick={() => aoAbrir(t)}>
        <b>{maskTexto(t.titulo)}</b>
        {t.descricao && <span className="tarefa-descricao">{maskTexto(t.descricao)}</span>}
        <small>
          <span className={atraso > 0 ? 'is-atrasada' : ''}>
            {atraso > 0 ? <AlertCircle size={12} /> : <CalendarDays size={12} />}
            {rotuloDia(t.prazo ?? org.hoje, org.hoje)}{hora && ` ${hora}`}
          </span>
          {t.recorrencia && <span><Repeat size={12} />{rotuloRepeticao(t.recorrencia)}</span>}
          {subs.length > 0 && <span><ListTree size={12} />{subs.filter(feita).length}/{subs.length}</span>}
          {projeto && <span><i className="org-cor" style={{ background: projeto.cor }} />{maskTexto(projeto.nome)}</span>}
          {t.etiquetas.map(e => <span key={e}>@{maskTexto(e)}</span>)}
        </small>
      </button>
    </div>
  )
}

export function ModalTarefa({ org, tarefa, padrao, aoFechar }: {
  org: Organizacao; tarefa: Tarefa | null; padrao?: { prazo?: string; projeto_id?: string }; aoFechar: () => void
}) {
  const { maskTexto } = useHideValues()
  const prazo = tarefa ? tarefa.prazo : padrao?.prazo ?? org.hoje
  const [f, setF] = useState({
    titulo: tarefa?.titulo ?? '', descricao: tarefa?.descricao ?? '',
    dia: prazo?.slice(0, 10) ?? '', hora: horaDe(prazo) ?? '',
    prioridade: tarefa?.prioridade ?? ('media' as Prioridade),
    projeto_id: tarefa?.projeto_id ?? padrao?.projeto_id ?? '',
    recorrencia: tarefa?.recorrencia ?? '', etiquetas: tarefa?.etiquetas.join(', ') ?? '',
  })
  const [salvando, setSalvando] = useState(false)
  const [novaSub, setNovaSub] = useState('')
  const mudar = (parte: Partial<typeof f>) => setF(a => ({ ...a, ...parte }))
  const subs = tarefa ? org.tarefas.filter(x => x.parent_id === tarefa.id).sort((a, b) => a.criado_em.localeCompare(b.criado_em)) : []
  const repeticaoPropria = f.recorrencia && !REPETICOES.some(r => r.valor === f.recorrencia)

  async function salvar() {
    if (!f.titulo.trim() || salvando) return
    setSalvando(true)
    // hora sem dia, ou repeticao sem dia, contam a partir de hoje
    const dia = f.dia || (f.hora || f.recorrencia ? org.hoje : '')
    const valores = {
      titulo: f.titulo.trim(), descricao: f.descricao.trim() || null,
      prazo: dia ? (f.hora ? `${dia}T${f.hora}` : dia) : null,
      prioridade: f.prioridade, projeto_id: f.projeto_id || null, recorrencia: f.recorrencia || null,
      etiquetas: [...new Set(f.etiquetas.split(/[,\s]+/).map(e => e.replace(/^@/, '').toLowerCase()).filter(Boolean))],
    }
    const tabela = supabase.from('tarefas')
    const certo = await org.gravar(tarefa ? tabela.update(valores).eq('id', tarefa.id) : tabela.insert(valores), tarefa ? 'Tarefa atualizada.' : 'Tarefa criada.')
    setSalvando(false)
    if (certo) aoFechar()
  }

  async function excluir() {
    if (!tarefa) return
    const extra = subs.length ? ` e ${subs.length === 1 ? 'a subtarefa' : `as ${subs.length} subtarefas`}` : ''
    if (!confirm(`Excluir “${maskTexto(tarefa.titulo)}”${extra}? Não dá para desfazer.`)) return
    if (await org.gravar(supabase.from('tarefas').delete().eq('id', tarefa.id), 'Tarefa excluída.')) aoFechar()
  }

  async function adicionarSub() {
    const titulo = novaSub.trim()
    if (!tarefa || !titulo) return
    setNovaSub('')
    if (!await org.gravar(supabase.from('tarefas').insert({ titulo, parent_id: tarefa.id, projeto_id: tarefa.projeto_id, etiquetas: [] }))) setNovaSub(titulo)
  }

  return (
    <Janela
      titulo={tarefa ? 'Editar tarefa' : 'Nova tarefa'} aoFechar={aoFechar} aoEnviar={salvar}
      rodape={<Rodape aoExcluir={tarefa ? excluir : undefined} aoFechar={aoFechar} salvando={salvando} podeSalvar={!!f.titulo.trim()} />}
    >
      <label className="form-group">
        <span className="form-label">Tarefa</span>
        <input className="form-input" value={f.titulo} onChange={e => mudar({ titulo: e.target.value })} placeholder="O que precisa ser feito?" autoFocus={!tarefa} />
      </label>
      <label className="form-group">
        <span className="form-label">Descrição</span>
        <textarea className="form-textarea" rows={2} value={f.descricao} onChange={e => mudar({ descricao: e.target.value })} />
      </label>
      <div className="form-grid form-grid-2 org-par">
        <label className="form-group">
          <span className="form-label">Dia</span>
          <input type="date" className="form-input" value={f.dia} onChange={e => mudar({ dia: e.target.value })} />
        </label>
        <label className="form-group">
          <span className="form-label">Hora (opcional)</span>
          <input type="time" className="form-input" value={f.hora} onChange={e => mudar({ hora: e.target.value })} />
        </label>
      </div>
      <div className="form-group">
        <span className="form-label">Prioridade</span>
        <div className="org-prioridades" role="group" aria-label="Prioridade">
          {PRIORIDADES.map(p => (
            <button key={p.valor} type="button" className={`is-${p.valor}`} aria-pressed={f.prioridade === p.valor} onClick={() => mudar({ prioridade: p.valor })}><i />{p.nome}</button>
          ))}
        </div>
      </div>
      <div className="form-grid form-grid-2">
        <CampoProjeto org={org} valor={f.projeto_id} mudar={projeto_id => mudar({ projeto_id })} />
        <label className="form-group">
          <span className="form-label">Repetir</span>
          <select className="form-select" value={f.recorrencia} onChange={e => mudar({ recorrencia: e.target.value })}>
            {REPETICOES.map(r => <option key={r.valor} value={r.valor}>{r.nome}</option>)}
            {repeticaoPropria && <option value={f.recorrencia}>{rotuloRepeticao(f.recorrencia)}</option>}
          </select>
        </label>
      </div>
      <label className="form-group">
        <span className="form-label">Etiquetas</span>
        <input className="form-input" value={f.etiquetas} onChange={e => mudar({ etiquetas: e.target.value })} placeholder="gravação, cliente" autoCapitalize="none" />
      </label>
      {tarefa && !tarefa.parent_id && (
        <div className="form-group">
          <span className="form-label">Subtarefas</span>
          {subs.map(s => (
            <div key={s.id} className={`org-sub ${feita(s) ? 'is-feita' : ''}`}>
              <button type="button" className="tarefa-check" onClick={() => org.concluir(s)} aria-pressed={feita(s)} aria-label={feita(s) ? 'Reabrir subtarefa' : 'Concluir subtarefa'}><i><Check size={13} strokeWidth={3} /></i></button>
              <span>{maskTexto(s.titulo)}</span>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Excluir subtarefa" onClick={() => org.gravar(supabase.from('tarefas').delete().eq('id', s.id))}><X size={15} /></button>
            </div>
          ))}
          <div className="org-sub-nova">
            <input
              className="form-input" value={novaSub} onChange={e => setNovaSub(e.target.value)} placeholder="Adicionar subtarefa" aria-label="Nova subtarefa"
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); adicionarSub() } }}
            />
            <button type="button" className="btn btn-secondary btn-icon" onClick={adicionarSub} disabled={!novaSub.trim()} aria-label="Adicionar subtarefa"><Plus size={16} /></button>
          </div>
        </div>
      )}
    </Janela>
  )
}

// ---- compromisso ----

export function ModalEvento({ org, evento, dia, aoFechar }: { org: Organizacao; evento: Evento | null; dia: string; aoFechar: () => void }) {
  const { maskTexto } = useHideValues()
  const inicio = evento?.inicio ?? `${dia}T09:00`
  const fim = evento?.fim ?? fimPadrao(inicio)
  const [f, setF] = useState({
    titulo: evento?.titulo ?? '', local: evento?.local ?? '', recorrencia: evento?.recorrencia ?? ('unico' as Evento['recorrencia']),
    projeto_id: evento?.projeto_id ?? '', dia: inicio.slice(0, 10), hora: horaDe(inicio)!, diaFim: fim.slice(0, 10), horaFim: horaDe(fim)!,
  })
  const [salvando, setSalvando] = useState(false)
  const mudar = (parte: Partial<typeof f>) => setF(a => ({ ...a, ...parte }))
  const de = `${f.dia}T${f.hora}`, ate = `${f.diaFim}T${f.horaFim}`
  const completo = !!(f.titulo.trim() && f.dia && f.hora && f.diaFim && f.horaFim)
  const invertido = completo && ate < de

  // mudar o comeco leva o fim junto, com a mesma duracao em dias
  const mudarDia = (novo: string) => mudar(novo && f.dia ? { dia: novo, diaFim: somarDias(novo, Math.max(0, distancia(f.dia, f.diaFim || f.dia))) } : { dia: novo })
  const mudarHora = (hora: string) => {
    if (!hora || f.dia !== f.diaFim || hora < f.horaFim) return mudar({ hora })
    const novoFim = fimPadrao(`${f.dia}T${hora}`)
    mudar({ hora, diaFim: novoFim.slice(0, 10), horaFim: novoFim.slice(11) })
  }

  async function salvar() {
    if (!completo || invertido || salvando) return
    setSalvando(true)
    const valores = { titulo: f.titulo.trim(), local: f.local.trim() || null, inicio: de, fim: ate, recorrencia: f.recorrencia, projeto_id: f.projeto_id || null }
    const tabela = supabase.from('eventos')
    const certo = await org.gravar(evento ? tabela.update(valores).eq('id', evento.id) : tabela.insert({ ...valores, origem: 'web' }), evento ? 'Compromisso atualizado.' : 'Compromisso criado.')
    setSalvando(false)
    if (certo) aoFechar()
  }

  async function excluir() {
    if (!evento) return
    const serie = evento.recorrencia !== 'unico' ? ' Ele se repete: todas as datas somem.' : ''
    if (!confirm(`Excluir “${maskTexto(evento.titulo)}”?${serie} Não dá para desfazer.`)) return
    if (await org.gravar(supabase.from('eventos').delete().eq('id', evento.id), 'Compromisso excluído.')) aoFechar()
  }

  return (
    <Janela
      titulo={evento ? 'Editar compromisso' : 'Novo compromisso'} aoFechar={aoFechar} aoEnviar={salvar}
      rodape={<Rodape aoExcluir={evento ? excluir : undefined} aoFechar={aoFechar} salvando={salvando} podeSalvar={completo && !invertido} />}
    >
      {evento && evento.recorrencia !== 'unico' && (
        <p className="org-nota"><Repeat size={14} /> Este compromisso se repete. O que você mudar aqui vale para todas as datas.</p>
      )}
      <label className="form-group">
        <span className="form-label">Compromisso</span>
        <input className="form-input" value={f.titulo} onChange={e => mudar({ titulo: e.target.value })} placeholder="Ex.: Gravação, consulta, reunião" autoFocus={!evento} />
      </label>
      <div className="form-grid form-grid-2 org-par">
        <label className="form-group"><span className="form-label">Começa</span><input type="date" className="form-input" value={f.dia} onChange={e => mudarDia(e.target.value)} /></label>
        <label className="form-group"><span className="form-label">Hora</span><input type="time" className="form-input" value={f.hora} onChange={e => mudarHora(e.target.value)} /></label>
        <label className="form-group"><span className="form-label">Termina</span><input type="date" className="form-input" min={f.dia} value={f.diaFim} onChange={e => mudar({ diaFim: e.target.value })} /></label>
        <label className="form-group"><span className="form-label">Hora</span><input type="time" className="form-input" value={f.horaFim} onChange={e => mudar({ horaFim: e.target.value })} /></label>
      </div>
      {invertido && <p className="org-nota is-erro"><AlertCircle size={14} /> O fim está antes do começo.</p>}
      <div className="form-grid form-grid-2">
        <label className="form-group">
          <span className="form-label">Repetir</span>
          <select className="form-select" value={f.recorrencia} onChange={e => mudar({ recorrencia: e.target.value as Evento['recorrencia'] })}>
            <option value="unico">Não repete</option>
            <option value="semanal">Toda semana</option>
            <option value="mensal">Todo mês</option>
          </select>
        </label>
        <CampoProjeto org={org} valor={f.projeto_id} mudar={projeto_id => mudar({ projeto_id })} />
      </div>
      <label className="form-group">
        <span className="form-label">Local</span>
        <input className="form-input" value={f.local} onChange={e => mudar({ local: e.target.value })} placeholder="Opcional" />
      </label>
    </Janela>
  )
}

/** Move um compromisso para outro dia, mantendo horario e duracao. */
export function moverEvento(org: Organizacao, e: Evento, dia: string) {
  const n = distancia(e.inicio, dia)
  if (n === 0) return
  const fim = e.fim ?? fimPadrao(e.inicio)
  return org.gravar(
    supabase.from('eventos').update({ inicio: comDia(e.inicio, dia), fim: comDia(fim, somarDias(fim, n)) }).eq('id', e.id),
    `Movido para ${rotuloDia(dia, org.hoje).toLowerCase()}.`,
  )
}
