'use client'
import { useState } from 'react'
import { Plus, Search, StickyNote } from 'lucide-react'
import AppLayout from '@/components/layout/AppLayout'
import { Carregando, Janela, Rodape, Toast } from '@/components/organizacao/pecas'
import { useOrganizacao, type Organizacao } from '@/components/organizacao/useOrganizacao'
import { useHideValues } from '@/contexts/HideValuesContext'
import { supabase } from '@/lib/supabase'
import { paraDia, rotuloDia, type Nota } from '@/lib/organizacao'

export default function NotasPage() {
  const { maskTexto } = useHideValues()
  const org = useOrganizacao(['notas'])
  const [busca, setBusca] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [aberta, setAberta] = useState<{ nota: Nota | null } | null>(null)

  if (!org.liberado) return null

  const q = busca.trim().toLowerCase()
  const tags = [...new Set(org.notas.flatMap(n => n.tags))].sort()
  const lista = org.notas.filter(n =>
    (!tag || n.tags.includes(tag)) && (!q || [n.titulo, n.conteudo, ...n.tags].some(c => c?.toLowerCase().includes(q))))

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Notas</h1>
          <p className="page-subtitle">{org.notas.length === 1 ? '1 nota' : `${org.notas.length} notas`}</p>
        </div>
        <button className="btn btn-primary" onClick={() => setAberta({ nota: null })}><Plus size={16} /> Nova nota</button>
      </div>

      <div className="org-filtros">
        <label className="org-busca"><Search size={16} /><input className="form-input" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar nas notas" aria-label="Buscar nas notas" /></label>
        {tags.length > 0 && (
          <div className="nb-chips">
            {tags.map(t => <button key={t} type="button" className={tag === t ? 'is-ativa' : ''} aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)}>{maskTexto(t)}</button>)}
          </div>
        )}
      </div>

      {org.carregando ? <Carregando /> : lista.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><StickyNote size={44} strokeWidth={1.25} /></div>
          <div className="empty-state-title">{q || tag ? 'Nada encontrado' : 'Nenhuma nota ainda'}</div>
          <div className="empty-state-text">{q || tag ? 'Tente outra busca ou tire o filtro.' : 'Guarde aqui ideias, roteiros e o que não pode esquecer.'}</div>
        </div>
      ) : (
        <div className="notas">
          {lista.map(n => {
            const projeto = org.projetoDe(n.projeto_id)
            return (
              <button key={n.id} type="button" className="nb-card nota" onClick={() => setAberta({ nota: n })}>
                <b>{maskTexto(n.titulo || 'Sem título')}</b>
                <p>{maskTexto(n.conteudo)}</p>
                <small>
                  <span>{rotuloDia(paraDia(new Date(n.atualizado_em)), org.hoje)}</span>
                  {projeto && <span><i className="org-cor" style={{ background: projeto.cor }} />{maskTexto(projeto.nome)}</span>}
                  {n.tags.map(t => <span key={t}>#{maskTexto(t)}</span>)}
                </small>
              </button>
            )
          })}
        </div>
      )}

      {aberta && <ModalNota org={org} nota={aberta.nota} aoFechar={() => setAberta(null)} />}
      <Toast toast={org.toast} />
    </AppLayout>
  )
}

function ModalNota({ org, nota, aoFechar }: { org: Organizacao; nota: Nota | null; aoFechar: () => void }) {
  const { maskTexto } = useHideValues()
  const inicial = { titulo: nota?.titulo ?? '', conteudo: nota?.conteudo ?? '', tags: nota?.tags.join(', ') ?? '', projeto_id: nota?.projeto_id ?? '' }
  const [f, setF] = useState(inicial)
  const [salvando, setSalvando] = useState(false)
  const mudar = (parte: Partial<typeof f>) => setF(a => ({ ...a, ...parte }))

  // um toque fora da janela nao pode jogar fora um texto longo
  const fechar = () => {
    if (JSON.stringify(f) !== JSON.stringify(inicial) && !confirm('Fechar sem salvar o que você escreveu?')) return
    aoFechar()
  }

  async function salvar() {
    if (!f.conteudo.trim() || salvando) return
    setSalvando(true)
    const valores = {
      titulo: f.titulo.trim() || null, conteudo: f.conteudo, projeto_id: f.projeto_id || null,
      tags: [...new Set(f.tags.split(',').map(t => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))],
      atualizado_em: new Date().toISOString(),
    }
    const tabela = supabase.from('notas')
    const certo = await org.gravar(nota ? tabela.update(valores).eq('id', nota.id) : tabela.insert(valores), 'Nota salva.')
    setSalvando(false)
    if (certo) aoFechar()
  }

  async function excluir() {
    if (!nota || !confirm(`Excluir “${maskTexto(nota.titulo || 'Sem título')}”? Não dá para desfazer.`)) return
    if (await org.gravar(supabase.from('notas').delete().eq('id', nota.id), 'Nota excluída.')) aoFechar()
  }

  return (
    <Janela
      titulo={nota ? 'Editar nota' : 'Nova nota'} larga aoFechar={fechar} aoEnviar={salvar}
      rodape={<Rodape aoExcluir={nota ? excluir : undefined} aoFechar={fechar} salvando={salvando} podeSalvar={!!f.conteudo.trim()} />}
    >
      <input className="form-input nota-titulo" value={f.titulo} onChange={e => mudar({ titulo: e.target.value })} placeholder="Título" aria-label="Título" />
      <textarea className="form-textarea nota-texto" value={f.conteudo} onChange={e => mudar({ conteudo: e.target.value })} placeholder="Comece a escrever" aria-label="Texto da nota" autoFocus={!nota} />
      <div className="form-grid form-grid-2">
        <label className="form-group"><span className="form-label">Tags</span><input className="form-input" value={f.tags} onChange={e => mudar({ tags: e.target.value })} placeholder="ideia, roteiro" autoCapitalize="none" /></label>
        <label className="form-group">
          <span className="form-label">Cliente ou projeto</span>
          <select className="form-select" value={f.projeto_id} onChange={e => mudar({ projeto_id: e.target.value })}>
            <option value="">Nenhum</option>
            {org.projetos.filter(p => p.ativo || p.id === f.projeto_id).map(p => <option key={p.id} value={p.id}>{maskTexto(p.nome)}</option>)}
          </select>
        </label>
      </div>
    </Janela>
  )
}
