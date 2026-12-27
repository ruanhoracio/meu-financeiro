'use client'
import { useState, type ReactNode } from 'react'
import { AlertCircle, CalendarDays, ExternalLink, Film, RotateCcw, Timer } from 'lucide-react'
import { useHideValues } from '@/contexts/HideValuesContext'
import { supabase } from '@/lib/supabase'
import { comDia, distancia, paraDia, rotuloDia } from '@/lib/organizacao'
import { AGUARDANDO, ETAPAS_VIDEO, FORMATOS, diasParado, nomeFormato, urlSegura, type Etapa, type Video } from '@/lib/trabalho'
import { CampoProjeto, Janela, Rodape } from './pecas'
import type { Organizacao } from './useOrganizacao'

/** Abre fora do app. Com o olho fechado, o endereco nem fica escrito na pagina. */
export function LinkFora({ url, className, rotulo, children }: { url: string | null; className?: string; rotulo?: string; children: ReactNode }) {
  const { hidden } = useHideValues()
  const seguro = urlSegura(url)
  if (!seguro) return null
  if (hidden) return <button type="button" className={className} aria-label={rotulo} onClick={() => window.open(seguro, '_blank', 'noopener,noreferrer')}>{children}</button>
  return <a href={seguro} target="_blank" rel="noopener noreferrer" className={className} aria-label={rotulo}>{children}</a>
}

export function CampoLink({ rotulo, valor, mudar }: { rotulo: string; valor: string; mudar: (v: string) => void }) {
  return (
    <div className="form-group">
      <span className="form-label">{rotulo}</span>
      <div className="org-sub-nova">
        <input className="form-input" inputMode="url" autoCapitalize="none" value={valor} onChange={e => mudar(e.target.value)} placeholder="Cole o endereço" aria-label={rotulo} />
        {urlSegura(valor) && <LinkFora url={valor} className="btn btn-secondary btn-icon" rotulo={`Abrir ${rotulo.toLowerCase()}`}><ExternalLink size={16} /></LinkFora>}
      </div>
    </div>
  )
}

export function DetalhesVideo({ org, video: v }: { org: Organizacao; video: Video }) {
  const { maskTexto } = useHideValues()
  const projeto = org.projetoDe(v.projeto_id)
  const parado = diasParado(v)
  const entregue = v.estagio === 'entregue'
  const atrasado = !entregue && !!v.prazo && distancia(v.prazo, org.hoje) > 0
  return (
    <>
      <small>
        {projeto && <span><i className="org-cor" style={{ background: projeto.cor }} />{maskTexto(projeto.nome)}</span>}
        <span>{nomeFormato(v.formato)}</span>
      </small>
      <b>{maskTexto(v.titulo)}</b>
      <small>
        {v.prazo && !entregue && <span className={atrasado ? 'is-atrasada' : ''}><CalendarDays size={12} />{rotuloDia(v.prazo, org.hoje)}</span>}
        {entregue && v.entregue_em && <span><CalendarDays size={12} />Enviado {rotuloDia(paraDia(new Date(v.entregue_em)), org.hoje).toLowerCase()}</span>}
        {!!v.estimativa_horas && !entregue && <span><Timer size={12} />{v.estimativa_horas.toLocaleString('pt-BR')} h</span>}
        {v.aguardando !== 'eu' && !entregue && <span>Com {AGUARDANDO.find(a => a.valor === v.aguardando)?.nome.toLowerCase()}</span>}
        {v.rodadas_alteracao > 0 && <span><RotateCcw size={12} />{v.rodadas_alteracao === 1 ? '1 alteração' : `${v.rodadas_alteracao} alterações`}</span>}
        {parado >= 3 && <span className="is-atrasada"><AlertCircle size={12} />{parado} dias parado</span>}
      </small>
    </>
  )
}

/** Muda a etapa. Tirar de Enviado desfaz a entrega do mes, entao pergunta. */
export function moverVideo(org: Organizacao, v: Video, estagio: string) {
  if (v.estagio === estagio) return
  if (v.estagio === 'entregue' && !confirm('Tirar de Enviado? Se ele tiver uma entrega ligada, ela sai da tela Entregas.')) return
  org.mexer('videos', v.id, { estagio })
  return org.gravar(
    supabase.rpc('salvar_video', { id: v.id, estagio }),
    estagio === 'entregue' ? 'Enviado! Já conta nas entregas do mês.' : `Agora em ${ETAPAS_VIDEO.find(e => e.id === estagio)?.nome}.`,
  )
}

const numero = (s: string) => { const n = Number(s.replace(',', '.')); return s.trim() && Number.isFinite(n) && n >= 0 ? n : null }

export function ModalVideo({ org, video, etapa, aoFechar }: { org: Organizacao; video: Video | null; etapa?: string; aoFechar: () => void }) {
  const { maskTexto } = useHideValues()
  const [f, setF] = useState({
    titulo: video?.titulo ?? '', instrucoes: video?.instrucoes ?? '', projeto_id: video?.projeto_id ?? '', formato: video?.formato ?? 'reels',
    estagio: video?.estagio ?? ((etapa ?? 'briefing') as Etapa), dia: video?.prazo?.slice(0, 10) ?? '', aguardando: video?.aguardando ?? 'eu',
    estimativa: video?.estimativa_horas?.toLocaleString('pt-BR') ?? '', reais: video?.horas_reais?.toLocaleString('pt-BR') ?? '',
    rodadas: String(video?.rodadas_alteracao ?? 0), link_bruto: video?.link_bruto ?? '', link_entrega: video?.link_entrega ?? '',
  })
  const [salvando, setSalvando] = useState(false)
  const mudar = (parte: Partial<typeof f>) => setF(a => ({ ...a, ...parte }))

  async function salvar() {
    if (!f.titulo.trim() || salvando) return
    for (const [nome, valor] of [['do material bruto', f.link_bruto], ['da entrega', f.link_entrega]]) {
      if (valor.trim() && !urlSegura(valor)) return org.avisar(`O link ${nome} não parece um endereço.`, 'error')
    }
    if (video?.estagio === 'entregue' && f.estagio !== 'entregue' && !confirm('Tirar de Enviado? Se ele tiver uma entrega ligada, ela sai da tela Entregas.')) return
    setSalvando(true)
    const certo = await org.gravar(supabase.rpc('salvar_video', {
      ...(video ? { id: video.id } : {}),
      titulo: f.titulo.trim(), instrucoes: f.instrucoes.trim() || null, projeto_id: f.projeto_id || null, formato: f.formato, estagio: f.estagio,
      prazo: f.dia ? comDia(video?.prazo ?? f.dia, f.dia) : null, aguardando: f.aguardando,
      estimativa_horas: numero(f.estimativa), horas_reais: numero(f.reais), rodadas_alteracao: Math.trunc(numero(f.rodadas) ?? 0),
      link_bruto: urlSegura(f.link_bruto), link_entrega: urlSegura(f.link_entrega),
    }), video ? 'Vídeo atualizado.' : 'Vídeo criado.')
    setSalvando(false)
    if (certo) aoFechar()
  }

  async function excluir() {
    if (!video || !confirm(`Excluir “${maskTexto(video.titulo)}”? Não dá para desfazer. Se ele já conta como entrega do mês, ela continua em Entregas.`)) return
    if (await org.gravar(supabase.from('videos').delete().eq('id', video.id), 'Vídeo excluído.')) aoFechar()
  }

  return (
    <Janela titulo={video ? 'Editar vídeo' : 'Novo vídeo'} aoFechar={aoFechar} aoEnviar={salvar}
      rodape={<Rodape aoExcluir={video ? excluir : undefined} aoFechar={aoFechar} salvando={salvando} podeSalvar={!!f.titulo.trim()} />}>
      <label className="form-group"><span className="form-label">Vídeo</span><input className="form-input" value={f.titulo} onChange={e => mudar({ titulo: e.target.value })} placeholder="Nome do vídeo" autoFocus={!video} /></label>
      <div className="form-grid form-grid-2 org-par">
        <label className="form-group"><span className="form-label">Etapa</span>
          <select className="form-select" value={f.estagio} onChange={e => mudar({ estagio: e.target.value as Etapa })}>{ETAPAS_VIDEO.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
        <label className="form-group"><span className="form-label">Formato</span>
          <select className="form-select" value={f.formato} onChange={e => mudar({ formato: e.target.value })}>{FORMATOS.map(x => <option key={x.valor} value={x.valor}>{x.nome}</option>)}</select></label>
      </div>
      <CampoProjeto org={org} valor={f.projeto_id} mudar={projeto_id => mudar({ projeto_id })} />
      <div className="form-grid form-grid-2 org-par">
        <label className="form-group"><span className="form-label">Prazo</span><input type="date" className="form-input" value={f.dia} onChange={e => mudar({ dia: e.target.value })} /></label>
        <label className="form-group"><span className="form-label">Está com</span>
          <select className="form-select" value={f.aguardando} onChange={e => mudar({ aguardando: e.target.value })}>{AGUARDANDO.map(a => <option key={a.valor} value={a.valor}>{a.nome}</option>)}</select></label>
      </div>
      <label className="form-group"><span className="form-label">Instruções</span><textarea className="form-textarea" rows={3} value={f.instrucoes} onChange={e => mudar({ instrucoes: e.target.value })} placeholder="O que o cliente pediu" /></label>
      <CampoLink rotulo="Material bruto" valor={f.link_bruto} mudar={link_bruto => mudar({ link_bruto })} />
      <CampoLink rotulo="Entrega final" valor={f.link_entrega} mudar={link_entrega => mudar({ link_entrega })} />
      <div className="form-grid org-trio">
        <label className="form-group"><span className="form-label">Horas previstas</span><input className="form-input" inputMode="decimal" value={f.estimativa} onChange={e => mudar({ estimativa: e.target.value })} /></label>
        <label className="form-group"><span className="form-label">Horas gastas</span><input className="form-input" inputMode="decimal" value={f.reais} onChange={e => mudar({ reais: e.target.value })} /></label>
        <label className="form-group"><span className="form-label">Alterações</span><input className="form-input" type="number" min={0} inputMode="numeric" value={f.rodadas} onChange={e => mudar({ rodadas: e.target.value })} /></label>
      </div>
    </Janela>
  )
}

/** Bloco da tela Hoje: o que esta em producao e como vao as entregas do mes. */
export function VideosDeHoje({ org, aoAbrir }: { org: Organizacao; aoAbrir: (v: Video) => void }) {
  const ativos = org.videos.filter(v => v.estagio !== 'entregue').sort((a, b) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999'))
  const doMes = org.entregas.filter(e => e.ano === Number(org.hoje.slice(0, 4)) && e.mes === Number(org.hoje.slice(5, 7)))
  return (
    <>
      {ativos.slice(0, 5).map(v => (
        <button key={v.id} type="button" className="video-linha" onClick={() => aoAbrir(v)}>
          <Film size={18} /><span className="quadro-texto"><DetalhesVideo org={org} video={v} /></span>
        </button>
      ))}
      {ativos.length === 0 && <p className="nb-vazio">Nenhum vídeo em andamento.</p>}
      {doMes.length > 0 && <p className="org-nota">Entregas do mês: {doMes.filter(e => e.concluido).length} de {doMes.length}</p>}
    </>
  )
}
