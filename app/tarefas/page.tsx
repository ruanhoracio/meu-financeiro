'use client'
import { useEffect, useMemo, useState } from 'react'
import { Archive, ArchiveRestore, CheckCircle2, FolderCog, Plus, Search } from 'lucide-react'
import AppLayout from '@/components/layout/AppLayout'
import Captura from '@/components/organizacao/Captura'
import { Carregando, Janela, LinhaTarefa, ModalTarefa, Toast } from '@/components/organizacao/pecas'
import { diaDaTarefa, feita, useOrganizacao, type Organizacao } from '@/components/organizacao/useOrganizacao'
import { useHideValues } from '@/contexts/HideValuesContext'
import { supabase } from '@/lib/supabase'
import { ORDEM_PRIORIDADE, comDia, diaPorExtenso, rotuloDia, somarDias, type Tarefa } from '@/lib/organizacao'

type Vista = 'hoje' | 'breve' | 'entrada' | 'feitas'
const VISTAS: { id: Vista; nome: string }[] = [
  { id: 'hoje', nome: 'Hoje' }, { id: 'breve', nome: 'Em breve' }, { id: 'entrada', nome: 'Sem projeto' }, { id: 'feitas', nome: 'Feitas' },
]
const CORES = ['#7E9CC4', '#3B82F6', '#1F8A5B', '#84CC16', '#F59E0B', '#FF5A3D', '#EC4899', '#8B5CF6']
const POR_PAGINA = 40

export default function TarefasPage() {
  const { maskTexto } = useHideValues()
  const org = useOrganizacao(['tarefas'])
  const { hoje, tarefas } = org
  const [vista, setVista] = useState<Vista>('hoje')
  const [projetoId, setProjetoId] = useState<string | null>(null)
  const [etiqueta, setEtiqueta] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [quantas, setQuantas] = useState(POR_PAGINA)
  const [aberta, setAberta] = useState<{ tarefa: Tarefa | null } | null>(null)
  const [gerindo, setGerindo] = useState(false)

  useEffect(() => setQuantas(POR_PAGINA), [vista, projetoId, etiqueta, busca])

  const raiz = useMemo(() => tarefas.filter(t => !t.parent_id), [tarefas])
  const abertas = useMemo(() => raiz.filter(t => !feita(t)).sort((a, b) =>
    ORDEM_PRIORIDADE[a.prioridade] - ORDEM_PRIORIDADE[b.prioridade] || (a.prazo ?? hoje).localeCompare(b.prazo ?? hoje) || a.ordem - b.ordem), [raiz, hoje])
  const etiquetas = useMemo(() => [...new Set(abertas.flatMap(t => t.etiquetas))].sort(), [abertas])

  if (!org.liberado) return null

  const q = busca.trim().toLowerCase()
  const passa = (t: Tarefa) =>
    (!projetoId || t.projeto_id === projetoId) && (!etiqueta || t.etiquetas.includes(etiqueta)) &&
    (!q || [t.titulo, t.descricao, org.projetoDe(t.projeto_id)?.nome, ...t.etiquetas].some(c => c?.toLowerCase().includes(q)))

  const visiveis = abertas.filter(passa)
  const feitas = raiz.filter(t => feita(t) && passa(t)).sort((a, b) => (b.concluida_em ?? b.criado_em).localeCompare(a.concluida_em ?? a.criado_em))
  const dia = (t: Tarefa) => diaDaTarefa(t, hoje)
  const atrasadas = visiveis.filter(t => dia(t) < hoje)
  const conta: Record<Vista, number> = {
    hoje: abertas.filter(t => dia(t) <= hoje).length, breve: abertas.filter(t => dia(t) > hoje).length,
    entrada: abertas.filter(t => !t.projeto_id).length, feitas: 0,
  }

  type Grupo = { titulo: string; itens: Tarefa[]; atrasadas?: boolean }
  const grupos: Grupo[] = []
  // buscar ou filtrar olha todas as datas; as abas olham so o periodo delas
  const tudo = !!(q || projetoId || etiqueta) && vista !== 'feitas'
  if (vista === 'feitas') grupos.push({ titulo: 'Feitas', itens: feitas.slice(0, quantas) })
  else {
    const lista = vista === 'entrada' ? visiveis.filter(t => !t.projeto_id) : visiveis
    if (tudo || vista !== 'breve') {
      grupos.push({ titulo: 'Atrasadas', itens: lista.filter(t => dia(t) < hoje), atrasadas: true })
      grupos.push({ titulo: 'Hoje', itens: lista.filter(t => dia(t) === hoje) })
    }
    if (tudo || vista !== 'hoje') {
      const futuras = lista.filter(t => dia(t) > hoje)
      for (const d of [...new Set(futuras.map(dia))].sort()) {
        grupos.push({ titulo: d <= somarDias(hoje, 6) ? `${rotuloDia(d, hoje)} · ${diaPorExtenso(d).split(', ')[1]}` : diaPorExtenso(d), itens: futuras.filter(t => dia(t) === d) })
      }
    }
    if (tudo) grupos.push({ titulo: 'Já feitas', itens: feitas.slice(0, quantas) })
  }
  const comItens = grupos.filter(g => g.itens.length)

  const passarParaHoje = () => org.gravar(
    // mantem o horario de cada uma, por isso vai uma a uma
    Promise.all(atrasadas.map(t => supabase.from('tarefas').update({ prazo: comDia(t.prazo!, hoje) }).eq('id', t.id)))
      .then(rs => rs.find(r => r.error) ?? rs[0]),
    `${atrasadas.length === 1 ? 'Uma tarefa passou' : `${atrasadas.length} tarefas passaram`} para hoje.`,
  )

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Tarefas</h1>
          <p className="page-subtitle">{abertas.length === 0 ? 'Tudo em dia' : `${abertas.length} em aberto`}</p>
        </div>
        <div className="org-acoes">
          <button className="btn btn-secondary" onClick={() => setGerindo(true)}><FolderCog size={16} /> Projetos</button>
          <button className="btn btn-primary" onClick={() => setAberta({ tarefa: null })}><Plus size={16} /> Nova tarefa</button>
        </div>
      </div>

      <Captura org={org} soTarefa projetoPadrao={projetoId ?? undefined} diaPadrao={vista === 'breve' ? somarDias(hoje, 1) : undefined} />

      <div className="org-filtros">
        <div className="dash-abas" role="group" aria-label="Período">
          {VISTAS.map(v => (
            <button key={v.id} type="button" aria-pressed={vista === v.id} onClick={() => setVista(v.id)}>{v.nome}{conta[v.id] > 0 && <small> {conta[v.id]}</small>}</button>
          ))}
        </div>
        <label className="org-busca"><Search size={16} /><input className="form-input" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar tarefa" aria-label="Buscar tarefa" /></label>
      </div>

      {(org.projetosAtivos.length > 0 || etiquetas.length > 0) && (
        <div className="nb-chips org-chips">
          {org.projetosAtivos.map(p => (
            <button key={p.id} type="button" className={projetoId === p.id ? 'is-ativa' : ''} aria-pressed={projetoId === p.id} onClick={() => setProjetoId(projetoId === p.id ? null : p.id)}>
              <i className="org-cor" style={{ background: p.cor }} />{maskTexto(p.nome)}
            </button>
          ))}
          {etiquetas.map(e => (
            <button key={e} type="button" className={etiqueta === e ? 'is-ativa' : ''} aria-pressed={etiqueta === e} onClick={() => setEtiqueta(etiqueta === e ? null : e)}>@{maskTexto(e)}</button>
          ))}
        </div>
      )}

      {org.carregando ? <Carregando /> : comItens.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><CheckCircle2 size={44} strokeWidth={1.25} /></div>
          <div className="empty-state-title">{tudo ? 'Nada encontrado' : vista === 'feitas' ? 'Nada feito ainda' : 'Tudo em dia'}</div>
          <div className="empty-state-text">{tudo ? 'Tente outra busca ou tire o filtro.' : vista === 'breve' ? 'Nenhuma tarefa marcada para os próximos dias.' : 'Escreva ali em cima o que precisa fazer, com o dia, e aperte Enter.'}</div>
        </div>
      ) : (
        <div className="nb-card org-grupos">
          {comItens.map(g => (
            <section key={g.titulo}>
              <div className={`org-grupo ${g.atrasadas ? 'is-atrasada' : ''}`}>
                <h3>{g.titulo}</h3><small>{g.titulo.endsWith('eitas') ? feitas.length : g.itens.length}</small>
                {g.atrasadas && <button type="button" className="btn btn-ghost btn-sm" onClick={passarParaHoje}>Passar para hoje</button>}
              </div>
              {g.itens.map(t => <LinhaTarefa key={t.id} org={org} tarefa={t} aoAbrir={x => setAberta({ tarefa: x })} />)}
            </section>
          ))}
          {(vista === 'feitas' || tudo) && feitas.length > quantas && <button type="button" className="btn btn-secondary" onClick={() => setQuantas(n => n + POR_PAGINA)}>Mostrar mais</button>}
        </div>
      )}

      {aberta && (
        <ModalTarefa
          org={org} tarefa={aberta.tarefa} aoFechar={() => setAberta(null)}
          padrao={{ projeto_id: projetoId ?? undefined, prazo: vista === 'breve' ? somarDias(hoje, 1) : undefined }}
        />
      )}
      {gerindo && <ModalProjetos org={org} aoFechar={() => setGerindo(false)} />}
      <Toast toast={org.toast} />
    </AppLayout>
  )
}

function ModalProjetos({ org, aoFechar }: { org: Organizacao; aoFechar: () => void }) {
  const { maskTexto } = useHideValues()
  const [nome, setNome] = useState('')
  const [cor, setCor] = useState(CORES[0])
  const [salvando, setSalvando] = useState(false)
  const ordenados = [...org.projetos].sort((a, b) => Number(b.ativo) - Number(a.ativo))

  async function criar() {
    if (!nome.trim() || salvando) return
    setSalvando(true)
    if (await org.gravar(supabase.from('projetos').insert({ nome: nome.trim(), cor, tipo: 'cliente', ativo: true }), 'Projeto criado.')) setNome('')
    setSalvando(false)
  }

  return (
    <Janela titulo="Clientes e projetos" aoFechar={aoFechar} aoEnviar={criar} rodape={<button type="button" className="btn btn-secondary" onClick={aoFechar}>Fechar</button>}>
      <div className="org-sub-nova">
        <input className="form-input" value={nome} onChange={e => setNome(e.target.value)} placeholder="Novo cliente ou projeto" aria-label="Nome do novo projeto" />
        <button type="submit" className="btn btn-primary" disabled={!nome.trim() || salvando}><Plus size={16} /> Criar</button>
      </div>
      <div className="org-cores" role="group" aria-label="Cor">
        {CORES.map((c, i) => <button key={c} type="button" aria-label={`Cor ${i + 1}`} aria-pressed={cor === c} style={{ background: c }} onClick={() => setCor(c)} />)}
      </div>
      <div>
        {ordenados.map(p => (
          <div key={p.id} className={`org-sub ${p.ativo ? '' : 'is-feita'}`}>
            <i className="org-cor" style={{ background: p.cor }} />
            <span>{maskTexto(p.nome)}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => org.gravar(supabase.from('projetos').update({ ativo: !p.ativo }).eq('id', p.id), p.ativo ? 'Projeto arquivado. As tarefas dele continuam aqui.' : 'Projeto de volta.')}>
              {p.ativo ? <><Archive size={14} /> Arquivar</> : <><ArchiveRestore size={14} /> Reativar</>}
            </button>
          </div>
        ))}
      </div>
    </Janela>
  )
}
