'use client'
import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import AppLayout from '@/components/layout/AppLayout'
import Quadro from '@/components/organizacao/Quadro'
import { Carregando, Toast } from '@/components/organizacao/pecas'
import { DetalhesVideo, ModalVideo, moverVideo } from '@/components/organizacao/trabalho'
import { useOrganizacao } from '@/components/organizacao/useOrganizacao'
import { useHideValues } from '@/contexts/HideValuesContext'
import { ETAPAS_VIDEO, type Video } from '@/lib/trabalho'

export default function PipelinePage() {
  const { maskTexto } = useHideValues()
  const org = useOrganizacao(['videos'])
  const [projetoId, setProjetoId] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState<{ video: Video | null; etapa?: string } | null>(null)

  if (!org.liberado) return null

  const q = busca.trim().toLowerCase()
  const lista = org.videos.filter(v => (!projetoId || v.projeto_id === projetoId) &&
    (!q || [v.titulo, v.instrucoes, org.projetoDe(v.projeto_id)?.nome].some(c => c?.toLowerCase().includes(q))))
  const andamento = org.videos.filter(v => v.estagio !== 'entregue').length
  // em producao: prazo mais perto primeiro; enviados: mais recente primeiro
  const itensDe = (etapa: string) => lista.filter(v => v.estagio === etapa).sort((a, b) => etapa === 'entregue'
    ? b.movido_em.localeCompare(a.movido_em)
    : (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999') || b.criado_em.localeCompare(a.criado_em))

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pipeline</h1>
          <p className="page-subtitle">{andamento === 0 ? 'Nenhum vídeo em andamento' : andamento === 1 ? '1 vídeo em andamento' : `${andamento} vídeos em andamento`}</p>
        </div>
        <button className="btn btn-primary" onClick={() => setAberto({ video: null })}><Plus size={16} /> Novo vídeo</button>
      </div>

      <div className="org-filtros">
        <label className="org-busca"><Search size={16} /><input className="form-input" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar vídeo" aria-label="Buscar vídeo" /></label>
      </div>
      {org.projetosAtivos.length > 0 && (
        <div className="nb-chips org-chips">
          {org.projetosAtivos.map(p => (
            <button key={p.id} type="button" className={projetoId === p.id ? 'is-ativa' : ''} aria-pressed={projetoId === p.id} onClick={() => setProjetoId(projetoId === p.id ? null : p.id)}>
              <i className="org-cor" style={{ background: p.cor }} />{maskTexto(p.nome)}
            </button>
          ))}
        </div>
      )}

      {org.carregando ? <Carregando /> : (
        <Quadro
          colunas={ETAPAS_VIDEO} itensDe={itensDe}
          mover={(v, etapa) => moverVideo(org, v, etapa)}
          novo={etapa => setAberto({ video: null, etapa })} abrir={video => setAberto({ video })}
          cartao={v => <DetalhesVideo org={org} video={v} />}
        />
      )}

      {aberto && <ModalVideo org={org} video={aberto.video} etapa={aberto.etapa} aoFechar={() => setAberto(null)} />}
      <Toast toast={org.toast} />
    </AppLayout>
  )
}
