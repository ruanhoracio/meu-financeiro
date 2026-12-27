'use client'
import { useRef, useState } from 'react'
import { ChevronDown, Link2, Pencil, Plus, Search, Star } from 'lucide-react'
import AppLayout from '@/components/layout/AppLayout'
import { Carregando, Janela, Rodape, Toast } from '@/components/organizacao/pecas'
import { LinkFora } from '@/components/organizacao/trabalho'
import { useOrganizacao, type Organizacao } from '@/components/organizacao/useOrganizacao'
import { useHideValues } from '@/contexts/HideValuesContext'
import { supabase } from '@/lib/supabase'
import { dominio, urlSegura, type LinkUtil } from '@/lib/trabalho'

const nomeDe = (l: LinkUtil) => l.titulo || dominio(l.url)
const ordenarNomes = (nomes: Iterable<string>) => [...new Set(nomes)].sort((a, b) => a.localeCompare(b, 'pt-BR'))

export default function LinksPage() {
  const { maskTexto } = useHideValues()
  const org = useOrganizacao(['links'])
  const { links } = org
  const [busca, setBusca] = useState('')
  const [fechadas, setFechadas] = useState<string[]>([])
  const [aberto, setAberto] = useState<{ link: LinkUtil | null; colecao?: string } | null>(null)
  const [colecaoAberta, setColecaoAberta] = useState<string | null>(null)

  if (!org.liberado) return null

  const q = busca.trim().toLowerCase()
  const achados = links.filter(l => !q || [l.titulo, l.descricao, l.url, l.colecao, ...l.tags].some(c => c?.toLowerCase().includes(q)))
  const colecoes = ordenarNomes(achados.map(l => l.colecao))
  const favoritos = links.filter(l => l.favorito)
  const total = new Set(links.map(l => l.colecao)).size

  const favoritar = (l: LinkUtil) => {
    org.mexer('links', l.id, { favorito: !l.favorito })
    org.gravar(supabase.from('links').update({ favorito: !l.favorito }).eq('id', l.id))
  }

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Links</h1>
          <p className="page-subtitle">{links.length === 1 ? '1 link' : `${links.length} links`} em {total === 1 ? '1 coleção' : `${total} coleções`}</p>
        </div>
        <button className="btn btn-primary" onClick={() => setAberto({ link: null })}><Plus size={16} /> Novo link</button>
      </div>

      <div className="org-filtros">
        <label className="org-busca"><Search size={16} /><input className="form-input" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar link" aria-label="Buscar link" /></label>
      </div>

      {org.carregando ? <Carregando /> : colecoes.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><Link2 size={44} strokeWidth={1.25} /></div>
          <div className="empty-state-title">{q ? 'Nada encontrado' : 'Nenhum link ainda'}</div>
          <div className="empty-state-text">{q ? 'Tente outra busca.' : 'Guarde aqui os sites e ferramentas que você usa.'}</div>
        </div>
      ) : (
        <div className="org-pilha">
          {favoritos.length > 0 && !q && (
            <div className="nb-chips links-favoritos">
              {favoritos.map(l => <LinkFora key={l.id} url={l.url}><Star size={13} fill="currentColor" />{maskTexto(nomeDe(l))}</LinkFora>)}
            </div>
          )}
          {colecoes.map(nome => {
            const itens = achados.filter(l => l.colecao === nome).sort((a, b) => Number(b.favorito) - Number(a.favorito) || a.ordem - b.ordem)
            const fechada = fechadas.includes(nome) && !q
            return (
              <section key={nome} className="nb-card">
                <div className="links-topo">
                  <button type="button" className="links-nome" aria-expanded={!fechada} onClick={() => setFechadas(f => (f.includes(nome) ? f.filter(x => x !== nome) : [...f, nome]))}>
                    <ChevronDown size={16} /><h3>{maskTexto(nome)}</h3><small>{itens.length}</small>
                  </button>
                  <button type="button" className="btn btn-ghost btn-icon" onClick={() => setColecaoAberta(nome)} aria-label="Editar coleção"><Pencil size={15} /></button>
                  <button type="button" className="btn btn-ghost btn-icon" onClick={() => setAberto({ link: null, colecao: nome })} aria-label="Adicionar link nesta coleção"><Plus size={16} /></button>
                </div>
                {!fechada && (
                  <div className="links-grade">
                    {itens.map(l => (
                      <div key={l.id} className="link-cartao">
                        <LinkFora url={l.url} className="link-abrir">
                          <i aria-hidden="true">{maskTexto(nomeDe(l)).charAt(0).toUpperCase()}</i>
                          <span><b>{maskTexto(nomeDe(l))}</b><small>{maskTexto(l.descricao || dominio(l.url))}</small></span>
                        </LinkFora>
                        <button type="button" className={`link-estrela ${l.favorito ? 'is-favorito' : ''}`} aria-pressed={l.favorito} aria-label="Favorito" onClick={() => favoritar(l)}><Star size={15} fill={l.favorito ? 'currentColor' : 'none'} /></button>
                        <button type="button" aria-label="Editar link" onClick={() => setAberto({ link: l })}><Pencil size={14} /></button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}

      {aberto && <ModalLink org={org} {...aberto} aoFechar={() => setAberto(null)} />}
      {colecaoAberta !== null && <ModalColecao org={org} nome={colecaoAberta} aoFechar={() => setColecaoAberta(null)} />}
      <Toast toast={org.toast} />
    </AppLayout>
  )
}

function ModalLink({ org, link, colecao, aoFechar }: { org: Organizacao; link: LinkUtil | null; colecao?: string; aoFechar: () => void }) {
  const { hidden, maskTexto } = useHideValues()
  const nomes = ordenarNomes(org.links.map(l => l.colecao))
  const [f, setF] = useState({ url: link?.url ?? '', titulo: link?.titulo ?? '', descricao: link?.descricao ?? '', colecao: link?.colecao ?? colecao ?? nomes[0] ?? 'Geral' })
  const [salvando, setSalvando] = useState(false)
  const [lendo, setLendo] = useState(false)
  const lido = useRef(link?.url ?? '')
  const mudar = (parte: Partial<typeof f>) => setF(a => ({ ...a, ...parte }))
  const url = urlSegura(f.url)

  // ao sair do campo, puxa titulo e descricao do proprio site, sem trocar o que ja foi escrito
  async function lerSite() {
    if (!url || lido.current === url || (f.titulo && f.descricao)) return
    lido.current = url
    setLendo(true)
    const { data } = await supabase.rpc('info_link', { url })
    setLendo(false)
    if (data) setF(a => ({ ...a, titulo: a.titulo || data.titulo, descricao: a.descricao || data.descricao }))
  }

  async function salvar() {
    if (!url || salvando) return
    setSalvando(true)
    const destino = f.colecao.trim() || 'Geral'
    const valores = { url, titulo: f.titulo.trim() || null, descricao: f.descricao.trim() || null, colecao: destino }
    const ultima = Math.max(-1, ...org.links.filter(l => l.colecao === destino).map(l => l.ordem))
    const tabela = supabase.from('links')
    const certo = await org.gravar(link ? tabela.update(valores).eq('id', link.id) : tabela.insert({ ...valores, ordem: ultima + 1, tags: [] }), link ? 'Link atualizado.' : 'Link guardado.')
    setSalvando(false)
    if (certo) aoFechar()
  }

  async function excluir() {
    if (!link || !confirm(`Excluir “${maskTexto(nomeDe(link))}”? Não dá para desfazer.`)) return
    if (await org.gravar(supabase.from('links').delete().eq('id', link.id), 'Link excluído.')) aoFechar()
  }

  return (
    <Janela titulo={link ? 'Editar link' : 'Novo link'} aoFechar={aoFechar} aoEnviar={salvar}
      rodape={<Rodape aoExcluir={link ? excluir : undefined} aoFechar={aoFechar} salvando={salvando} podeSalvar={!!url} />}>
      <label className="form-group"><span className="form-label">Endereço</span><input className="form-input" inputMode="url" autoCapitalize="none" value={f.url} onChange={e => mudar({ url: e.target.value })} onBlur={lerSite} placeholder="Cole o endereço do site" autoFocus={!link} /></label>
      <label className="form-group"><span className="form-label">Título</span><input className="form-input" value={f.titulo} onChange={e => mudar({ titulo: e.target.value })} placeholder={lendo ? 'Lendo o site...' : 'Se deixar vazio, usa o nome do site'} /></label>
      <label className="form-group"><span className="form-label">Descrição</span><input className="form-input" value={f.descricao} onChange={e => mudar({ descricao: e.target.value })} placeholder="Opcional" /></label>
      <div className="form-group">
        <span className="form-label">Coleção</span>
        <input className="form-input" value={f.colecao} onChange={e => mudar({ colecao: e.target.value })} aria-label="Coleção" placeholder="Escolha abaixo ou escreva uma nova" />
        {!hidden && <div className="nb-chips links-colecoes">{nomes.map(n => <button key={n} type="button" className={f.colecao === n ? 'is-ativa' : ''} aria-pressed={f.colecao === n} onClick={() => mudar({ colecao: n })}>{n}</button>)}</div>}
      </div>
    </Janela>
  )
}

function ModalColecao({ org, nome, aoFechar }: { org: Organizacao; nome: string; aoFechar: () => void }) {
  const { maskTexto } = useHideValues()
  const [novo, setNovo] = useState(nome)
  const [salvando, setSalvando] = useState(false)
  const dentro = org.links.filter(l => l.colecao === nome).length
  const para = novo.trim()

  async function salvar() {
    if (!para || salvando) return
    if (para === nome) return aoFechar()
    if (org.links.some(l => l.colecao === para) && !confirm(`Já existe “${maskTexto(para)}”. Juntar as duas coleções?`)) return
    setSalvando(true)
    const certo = await org.gravar(supabase.from('links').update({ colecao: para }).eq('colecao', nome), 'Coleção renomeada.')
    setSalvando(false)
    if (certo) aoFechar()
  }

  async function excluir() {
    if (!confirm(`Excluir a coleção “${maskTexto(nome)}” e ${dentro === 1 ? 'o link' : `os ${dentro} links`} dentro dela? Não dá para desfazer.`)) return
    if (await org.gravar(supabase.from('links').delete().eq('colecao', nome), 'Coleção excluída.')) aoFechar()
  }

  return (
    <Janela titulo="Editar coleção" aoFechar={aoFechar} aoEnviar={salvar} rodape={<Rodape aoExcluir={excluir} aoFechar={aoFechar} salvando={salvando} podeSalvar={!!para} />}>
      <label className="form-group"><span className="form-label">Nome</span><input className="form-input" value={novo} onChange={e => setNovo(e.target.value)} /></label>
    </Janela>
  )
}
