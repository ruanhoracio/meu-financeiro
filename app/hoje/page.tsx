'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, CalendarDays, CheckCircle2, ChevronRight, ListChecks } from 'lucide-react'
import AppLayout from '@/components/layout/AppLayout'
import Captura from '@/components/organizacao/Captura'
import { Carregando, LinhaTarefa, ModalEvento, ModalTarefa, Toast } from '@/components/organizacao/pecas'
import { ModalVideo, VideosDeHoje } from '@/components/organizacao/trabalho'
import { diaDaTarefa, feita, feitaEm, useOrganizacao } from '@/components/organizacao/useOrganizacao'
import { useAuth } from '@/contexts/AuthContext'
import { useHideValues } from '@/contexts/HideValuesContext'
import { DIAS, ORDEM_PRIORIDADE, aconteceEm, deDia, diaPorExtenso, horaDe, ocorrencias, somarDias, type Evento, type Tarefa } from '@/lib/organizacao'
import type { Video } from '@/lib/trabalho'

export default function HojePage() {
  const { user } = useAuth()
  const { maskTexto } = useHideValues()
  const org = useOrganizacao(['tarefas', 'eventos', 'videos', 'entregas'])
  const { hoje, tarefas, eventos } = org
  const [tarefa, setTarefa] = useState<Tarefa | null>(null)
  const [video, setVideo] = useState<Video | null>(null)
  const [evento, setEvento] = useState<{ evento: Evento | null; dia: string } | null>(null)

  const semana = useMemo(() => {
    const lista = ocorrencias(eventos, hoje, somarDias(hoje, 6))
    return Array.from({ length: 7 }, (_, i) => somarDias(hoje, i)).map(dia => ({ dia, itens: lista.filter(o => aconteceEm(o, dia)) }))
  }, [eventos, hoje])

  if (!org.liberado) return null

  const raiz = tarefas.filter(t => !t.parent_id)
  const paraHoje = raiz.filter(t => !feita(t) && diaDaTarefa(t, hoje) <= hoje)
    .sort((a, b) => ORDEM_PRIORIDADE[a.prioridade] - ORDEM_PRIORIDADE[b.prioridade] || diaDaTarefa(a, hoje).localeCompare(diaDaTarefa(b, hoje)))
  const atrasadas = paraHoje.filter(t => diaDaTarefa(t, hoje) < hoje).length
  const feitasHoje = raiz.filter(t => t.status === 'concluida' && feitaEm(t) === hoje)
  const repetidasHoje = raiz.filter(t => !feita(t) && t.recorrencia && feitaEm(t) === hoje)
  const agendaHoje = semana[0].itens
  const h = new Date().getHours()

  const numeros = [
    { nome: 'Para hoje', valor: paraHoje.length, Icone: ListChecks },
    { nome: 'Atrasadas', valor: atrasadas, Icone: AlertCircle, alerta: atrasadas > 0 },
    { nome: 'Na agenda', valor: agendaHoje.length, Icone: CalendarDays },
    { nome: 'Feitas hoje', valor: feitasHoje.length + repetidasHoje.length, Icone: CheckCircle2 },
  ]

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">{h < 5 || h >= 18 ? 'Boa noite' : h < 12 ? 'Bom dia' : 'Boa tarde'}, {user?.nome?.split(' ')[0]}</h1>
          <p className="page-subtitle">{diaPorExtenso(hoje)}</p>
        </div>
      </div>

      <Captura org={org} />

      {org.carregando ? <Carregando /> : (
        <>
          <div className="org-numeros">
            {numeros.map(n => (
              <div key={n.nome} className={`kpi-card ${n.alerta ? 'is-alerta' : ''}`}>
                <div className="kpi-head"><span className="kpi-label">{n.nome}</span><n.Icone size={16} /></div>
                <div className="kpi-value">{n.valor}</div>
              </div>
            ))}
          </div>

          <div className="org-colunas">
            <div className="org-pilha">
            <section className="nb-card">
              <div className="nb-card-topo"><h3>Tarefas</h3><Link href="/tarefas" className="org-ver">Ver todas <ChevronRight size={14} /></Link></div>
              {paraHoje.map(t => <LinhaTarefa key={t.id} org={org} tarefa={t} aoAbrir={setTarefa} />)}
              {paraHoje.length === 0 && <p className="nb-vazio">{feitasHoje.length + repetidasHoje.length ? 'Tudo feito por hoje.' : 'Nenhuma tarefa para hoje.'}</p>}
              {feitasHoje.map(t => <LinhaTarefa key={t.id} org={org} tarefa={t} aoAbrir={setTarefa} />)}
            </section>
            <section className="nb-card">
              <div className="nb-card-topo"><h3>Vídeos</h3><Link href="/pipeline" className="org-ver">Abrir o Pipeline <ChevronRight size={14} /></Link></div>
              <VideosDeHoje org={org} aoAbrir={setVideo} />
            </section>
            </div>

            <section className="nb-card">
              <div className="nb-card-topo"><h3>Agenda da semana</h3><Link href="/agenda" className="org-ver">Ver o mês <ChevronRight size={14} /></Link></div>
              {semana.map(({ dia, itens }, i) => (
                <div key={dia} className={`semana-dia ${i === 0 ? 'is-hoje' : ''}`}>
                  <button type="button" className="semana-data" onClick={() => setEvento({ evento: null, dia })} aria-label={`Novo compromisso em ${diaPorExtenso(dia)}`}>
                    <small>{DIAS[deDia(dia).getDay()].slice(0, 3)}</small><b>{deDia(dia).getDate()}</b>
                  </button>
                  <div>
                    {itens.map(o => (
                      <button key={o.chave} type="button" className="org-evento" onClick={() => setEvento({ evento: o.evento, dia })}>
                        <i className="org-cor" style={{ background: org.projetoDe(o.evento.projeto_id)?.cor ?? 'var(--color-primary)' }} />
                        <time>{o.inicio.slice(0, 10) === dia ? horaDe(o.inicio) : 'segue'}</time>
                        <span>{maskTexto(o.evento.titulo)}</span>
                      </button>
                    ))}
                    {itens.length === 0 && <span className="semana-livre">Livre</span>}
                  </div>
                </div>
              ))}
            </section>
          </div>
        </>
      )}

      {tarefa && <ModalTarefa org={org} tarefa={tarefa} aoFechar={() => setTarefa(null)} />}
      {video && <ModalVideo org={org} video={video} aoFechar={() => setVideo(null)} />}
      {evento && <ModalEvento org={org} evento={evento.evento} dia={evento.dia} aoFechar={() => setEvento(null)} />}
      <Toast toast={org.toast} />
    </AppLayout>
  )
}
