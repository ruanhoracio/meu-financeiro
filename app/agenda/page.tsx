'use client'
import { useMemo, useState } from 'react'
import { MapPin, Plus, Repeat } from 'lucide-react'
import AppLayout from '@/components/layout/AppLayout'
import CalendarioMes, { NavMes, limitesDaGrade, mudarMes, type ItemDoDia } from '@/components/organizacao/CalendarioMes'
import { Carregando, ModalEvento, Toast, moverEvento } from '@/components/organizacao/pecas'
import { useOrganizacao } from '@/components/organizacao/useOrganizacao'
import { useHideValues } from '@/contexts/HideValuesContext'
import { MESES, aconteceEm, deDia, diaPorExtenso, hojeDia, horaDe, ocorrencias, somarDias, type Evento } from '@/lib/organizacao'

export default function AgendaPage() {
  const { maskTexto } = useHideValues()
  const org = useOrganizacao(['eventos'])
  const { hoje, eventos } = org
  const [mes, setMes] = useState(() => hojeDia().slice(0, 7))
  const [dia, setDia] = useState(hojeDia)
  const [aberto, setAberto] = useState<Evento | null | undefined>(undefined) // undefined = fechado, null = novo

  const lista = useMemo(() => ocorrencias(eventos, ...limitesDaGrade(mes)), [eventos, mes])

  if (!org.liberado) return null

  const [primeiro, ultimo] = [`${mes}-01`, somarDias(`${mudarMes(mes, 1)}-01`, -1)]
  const noMes = lista.filter(o => o.inicio.slice(0, 10) <= ultimo && o.fim.slice(0, 10) >= primeiro).length
  const doDia = lista.filter(o => aconteceEm(o, dia))
  const cor = (e: Evento) => org.projetoDe(e.projeto_id)?.cor ?? 'var(--color-primary)'

  const itensDe = (d: string): ItemDoDia[] => lista.filter(o => aconteceEm(o, d)).map(o => ({
    chave: o.chave, titulo: maskTexto(o.evento.titulo), cor: cor(o.evento), arrastavel: o.evento.recorrencia === 'unico',
    hora: o.inicio.slice(0, 10) === d ? horaDe(o.inicio) : null,
    abrir: () => setAberto(o.evento), mover: para => { moverEvento(org, o.evento, para) },
  }))

  // ao trocar de mes, o dia escolhido vai junto: hoje, se for o mes atual, ou dia 1
  const irPara = (novo: string) => { setMes(novo); setDia(hoje.startsWith(novo) ? hoje : `${novo}-01`) }

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">{MESES[Number(mes.slice(5)) - 1]} <span className="agenda-ano">{mes.slice(0, 4)}</span></h1>
          <p className="page-subtitle">{noMes === 0 ? 'Nenhum compromisso' : noMes === 1 ? '1 compromisso' : `${noMes} compromissos`}</p>
        </div>
        <div className="org-acoes">
          <NavMes mes={mes} atual={hoje.slice(0, 7)} irPara={irPara} />
          <button className="btn btn-primary" onClick={() => setAberto(null)}><Plus size={16} /> Novo</button>
        </div>
      </div>

      {org.carregando ? <Carregando /> : (
        <div className="agenda">
          <CalendarioMes mes={mes} dia={dia} hoje={hoje} itensDe={itensDe} escolher={setDia} />

          <section className="nb-card agenda-lista" aria-live="polite">
            <div className="nb-card-topo"><h3>{diaPorExtenso(dia)}</h3></div>
            {doDia.map(o => (
              <button key={o.chave} type="button" className="agenda-cartao" style={{ '--cor': cor(o.evento) } as React.CSSProperties} onClick={() => setAberto(o.evento)}>
                <b>{maskTexto(o.evento.titulo)}</b>
                <small>
                  {o.inicio.slice(0, 10) === o.fim.slice(0, 10)
                    ? `${horaDe(o.inicio)} às ${horaDe(o.fim)}`
                    : `${deDia(o.inicio).getDate()}/${o.inicio.slice(5, 7)} ${horaDe(o.inicio)} até ${deDia(o.fim).getDate()}/${o.fim.slice(5, 7)} ${horaDe(o.fim)}`}
                  {o.evento.recorrencia !== 'unico' && <span><Repeat size={12} />{o.evento.recorrencia === 'semanal' ? 'Toda semana' : 'Todo mês'}</span>}
                  {o.evento.local && <span><MapPin size={12} />{maskTexto(o.evento.local)}</span>}
                </small>
              </button>
            ))}
            {doDia.length === 0 && <p className="nb-vazio">Dia livre.</p>}
            <button type="button" className="btn btn-secondary" onClick={() => setAberto(null)}><Plus size={16} /> Adicionar neste dia</button>
          </section>
        </div>
      )}

      {aberto !== undefined && <ModalEvento org={org} evento={aberto} dia={dia} aoFechar={() => setAberto(undefined)} />}
      <Toast toast={org.toast} />
    </AppLayout>
  )
}
