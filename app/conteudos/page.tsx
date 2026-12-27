'use client'
import { useState, type CSSProperties } from 'react'
import { CalendarDays, Check, ExternalLink, Plus, RefreshCw } from 'lucide-react'
import AppLayout from '@/components/layout/AppLayout'
import CalendarioMes, { NavMes, type ItemDoDia } from '@/components/organizacao/CalendarioMes'
import Quadro from '@/components/organizacao/Quadro'
import { Carregando, Janela, Rodape, Toast } from '@/components/organizacao/pecas'
import { CampoLink, LinkFora } from '@/components/organizacao/trabalho'
import { useOrganizacao, type Organizacao } from '@/components/organizacao/useOrganizacao'
import { useHideValues } from '@/contexts/HideValuesContext'
import { supabase } from '@/lib/supabase'
import { MESES, comDia, diaPorExtenso, hojeDia, horaDe, rotuloDia } from '@/lib/organizacao'
import { CANAIS, ETAPAS_CONTEUDO, nomeCanal, urlSegura, type Conteudo } from '@/lib/trabalho'

const etapaDe = (id: string) => ETAPAS_CONTEUDO.find(e => e.id === id) ?? ETAPAS_CONTEUDO[0]

export default function ConteudosPage() {
  const { maskTexto } = useHideValues()
  const org = useOrganizacao(['conteudos'])
  const { hoje, conteudos } = org
  const [vista, setVista] = useState<'calendario' | 'quadro'>('calendario')
  const [mes, setMes] = useState(() => hojeDia().slice(0, 7))
  const [dia, setDia] = useState(hojeDia)
  const [aberto, setAberto] = useState<{ conteudo: Conteudo | null; dia?: string; etapa?: string } | null>(null)
  const [sincronizando, setSincronizando] = useState(false)

  if (!org.liberado) return null

  const irPara = (novo: string) => { setMes(novo); setDia(hoje.startsWith(novo) ? hoje : `${novo}-01`) }
  const gravarMudanca = (c: Conteudo, mudanca: Partial<Conteudo>, msg: string) => {
    org.mexer('conteudos', c.id, mudanca)
    return org.gravar(supabase.from('conteudos').update({ ...mudanca, atualizado_em: new Date().toISOString() }).eq('id', c.id), msg)
  }
  const noDia = (d: string) => conteudos.filter(c => c.data?.slice(0, 10) === d)
  const itensDe = (d: string): ItemDoDia[] => noDia(d).map(c => ({
    chave: c.id, titulo: maskTexto(c.titulo), hora: horaDe(c.data), cor: etapaDe(c.status).cor, arrastavel: true,
    abrir: () => setAberto({ conteudo: c }),
    mover: para => { if (c.data!.slice(0, 10) !== para) gravarMudanca(c, { data: comDia(c.data!, para) }, `Movido para ${rotuloDia(para, hoje).toLowerCase()}.`) },
  }))
  const semData = conteudos.filter(c => !c.data)
  const postados = conteudos.filter(c => c.status === 'postado').length

  async function sincronizar() {
    setSincronizando(true)
    const { data, error } = await supabase.rpc('sincronizar_conteudos', {})
    setSincronizando(false)
    if (error) return org.avisar(error.code === 'ZERNIO_CHAVE' ? 'O Zernio ainda não está ligado ao mylife.' : 'Não sincronizou: ' + error.message, 'error')
    org.avisar(`Zernio: ${data.novos} ${data.novos === 1 ? 'novo' : 'novos'}, ${data.atualizados} ${data.atualizados === 1 ? 'atualizado' : 'atualizados'}.`)
    org.recarregar()
  }

  const detalhes = (c: Conteudo, comData = true) => (
    <>
      <b>{maskTexto(c.titulo)}</b>
      <small>
        {comData && c.data && <span><CalendarDays size={12} />{rotuloDia(c.data, hoje)}{horaDe(c.data) && ` ${horaDe(c.data)}`}</span>}
        {!comData && <span><i className="org-cor" style={{ background: etapaDe(c.status).cor }} />{etapaDe(c.status).nome}{horaDe(c.data) && `, ${horaDe(c.data)}`}</span>}
        {c.canais.map(x => <span key={x}>{nomeCanal(x)}</span>)}
        {c.zernio_status === 'failed' && <span className="is-atrasada">Falhou no Zernio</span>}
      </small>
    </>
  )

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Conteúdos</h1>
          <p className="page-subtitle">{conteudos.length} no total, {postados} já no ar</p>
        </div>
        <div className="org-acoes">
          <button className="btn btn-secondary" onClick={sincronizar} disabled={sincronizando}><RefreshCw size={16} /> {sincronizando ? 'Sincronizando...' : 'Sincronizar'}</button>
          <button className="btn btn-primary" onClick={() => setAberto({ conteudo: null })}><Plus size={16} /> Novo conteúdo</button>
        </div>
      </div>

      <div className="org-filtros">
        <div className="dash-abas" role="group" aria-label="Como ver">
          <button type="button" aria-pressed={vista === 'calendario'} onClick={() => setVista('calendario')}>Calendário</button>
          <button type="button" aria-pressed={vista === 'quadro'} onClick={() => setVista('quadro')}>Quadro</button>
        </div>
        {vista === 'calendario' && <div className="org-acoes"><strong className="conteudos-mes">{MESES[Number(mes.slice(5)) - 1]} {mes.slice(0, 4)}</strong><NavMes mes={mes} atual={hoje.slice(0, 7)} irPara={irPara} /></div>}
      </div>

      {org.carregando ? <Carregando /> : vista === 'quadro' ? (
        <Quadro
          colunas={ETAPAS_CONTEUDO}
          itensDe={etapa => { const l = conteudos.filter(c => c.status === etapa); return etapa === 'postado' ? l.reverse() : l }}
          mover={(c, status) => gravarMudanca(c, { status }, `Agora em ${etapaDe(status).nome}.`)}
          novo={etapa => setAberto({ conteudo: null, etapa })} abrir={conteudo => setAberto({ conteudo })}
          cartao={c => detalhes(c)}
        />
      ) : (
        <>
          <div className="agenda">
            <CalendarioMes mes={mes} dia={dia} hoje={hoje} itensDe={itensDe} escolher={setDia} />
            <section className="nb-card agenda-lista" aria-live="polite">
              <div className="nb-card-topo"><h3>{diaPorExtenso(dia)}</h3></div>
              {noDia(dia).map(c => (
                <div key={c.id} className="agenda-linha">
                  <button type="button" className="agenda-cartao" style={{ '--cor': etapaDe(c.status).cor } as CSSProperties} onClick={() => setAberto({ conteudo: c })}>{detalhes(c, false)}</button>
                  <LinkFora url={c.link} className="btn btn-ghost btn-icon" rotulo="Ver o post"><ExternalLink size={16} /></LinkFora>
                </div>
              ))}
              {noDia(dia).length === 0 && <p className="nb-vazio">Nada neste dia.</p>}
              <button type="button" className="btn btn-secondary" onClick={() => setAberto({ conteudo: null, dia })}><Plus size={16} /> Adicionar neste dia</button>
            </section>
          </div>
          {semData.length > 0 && (
            <section className="nb-card conteudos-soltos">
              <div className="nb-card-topo"><h3>Sem data</h3></div>
              {semData.map(c => <button key={c.id} type="button" className="agenda-cartao" style={{ '--cor': etapaDe(c.status).cor } as CSSProperties} onClick={() => setAberto({ conteudo: c })}>{detalhes(c, false)}</button>)}
            </section>
          )}
        </>
      )}

      {aberto && <ModalConteudo org={org} {...aberto} aoFechar={() => setAberto(null)} />}
      <Toast toast={org.toast} />
    </AppLayout>
  )
}

function ModalConteudo({ org, conteudo: c, dia, etapa, aoFechar }: { org: Organizacao; conteudo: Conteudo | null; dia?: string; etapa?: string; aoFechar: () => void }) {
  const { maskTexto } = useHideValues()
  const inicial = {
    titulo: c?.titulo ?? '', roteiro: c?.roteiro ?? '', status: c?.status ?? etapa ?? 'ideia', canais: c?.canais ?? [],
    dia: c?.data?.slice(0, 10) ?? dia ?? '', hora: horaDe(c?.data ?? null) ?? '', link: c?.link ?? '',
  }
  const [f, setF] = useState(inicial)
  const [salvando, setSalvando] = useState(false)
  const mudar = (parte: Partial<typeof f>) => setF(a => ({ ...a, ...parte }))

  const fechar = () => {
    if (JSON.stringify(f) !== JSON.stringify(inicial) && !confirm('Fechar sem salvar o que você escreveu?')) return
    aoFechar()
  }

  async function salvar() {
    if (!f.titulo.trim() || salvando) return
    if (f.link.trim() && !urlSegura(f.link)) return org.avisar('O link não parece um endereço.', 'error')
    setSalvando(true)
    const quando = f.dia || (f.hora ? org.hoje : '')
    const valores = {
      titulo: f.titulo.trim(), roteiro: f.roteiro.trim() ? f.roteiro : null, status: f.status, canais: f.canais, link: urlSegura(f.link),
      data: quando ? (f.hora ? `${quando}T${f.hora}` : quando) : null, atualizado_em: new Date().toISOString(),
    }
    const tabela = supabase.from('conteudos')
    const certo = await org.gravar(c ? tabela.update(valores).eq('id', c.id) : tabela.insert(valores), c ? 'Conteúdo atualizado.' : 'Conteúdo criado.')
    setSalvando(false)
    if (certo) aoFechar()
  }

  async function excluir() {
    if (!c || !confirm(`Excluir “${maskTexto(c.titulo)}”? Não dá para desfazer.${c.zernio_post_id ? ' O post não é apagado do Zernio, e volta para cá se você sincronizar.' : ''}`)) return
    if (await org.gravar(supabase.from('conteudos').delete().eq('id', c.id), 'Conteúdo excluído.')) aoFechar()
  }

  // um canal que veio do Zernio e nao esta na lista continua aparecendo
  const canais = [...CANAIS, ...f.canais.filter(x => !CANAIS.some(k => k.valor === x)).map(valor => ({ valor, nome: valor }))]
  return (
    <Janela titulo={c ? 'Editar conteúdo' : 'Novo conteúdo'} larga aoFechar={fechar} aoEnviar={salvar}
      rodape={<Rodape aoExcluir={c ? excluir : undefined} aoFechar={fechar} salvando={salvando} podeSalvar={!!f.titulo.trim()} />}>
      {c?.zernio_post_id && <p className="org-nota"><RefreshCw size={14} /> Veio do Zernio. Ao sincronizar, data, etapa, canais e link voltam a ser os de lá. Título e roteiro ficam como você deixar.</p>}
      <label className="form-group"><span className="form-label">Título</span><input className="form-input" value={f.titulo} onChange={e => mudar({ titulo: e.target.value })} autoFocus={!c} /></label>
      <label className="form-group"><span className="form-label">Roteiro</span><textarea className="form-textarea" rows={8} value={f.roteiro} onChange={e => mudar({ roteiro: e.target.value })} placeholder="Gancho, falas, pesquisa" /></label>
      <div className="form-grid org-trio">
        <label className="form-group"><span className="form-label">Etapa</span><select className="form-select" value={f.status} onChange={e => mudar({ status: e.target.value })}>{ETAPAS_CONTEUDO.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
        <label className="form-group"><span className="form-label">Dia</span><input type="date" className="form-input" value={f.dia} onChange={e => mudar({ dia: e.target.value })} /></label>
        <label className="form-group"><span className="form-label">Hora</span><input type="time" className="form-input" value={f.hora} onChange={e => mudar({ hora: e.target.value })} /></label>
      </div>
      <div className="form-group">
        <span className="form-label">Canais</span>
        <div className="nb-chips" role="group" aria-label="Canais">
          {canais.map(({ valor, nome }) => {
            const ligado = f.canais.includes(valor)
            return <button key={valor} type="button" className={ligado ? 'is-ativa' : ''} aria-pressed={ligado} onClick={() => mudar({ canais: ligado ? f.canais.filter(x => x !== valor) : [...f.canais, valor] })}>{ligado && <Check size={13} />}{nome}</button>
          })}
        </div>
      </div>
      <CampoLink rotulo="Link" valor={f.link} mudar={link => mudar({ link })} />
    </Janela>
  )
}
