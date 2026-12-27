'use client'
import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, MapPin, Plus, Repeat } from 'lucide-react'
import AppLayout from '@/components/layout/AppLayout'
import { Carregando, ModalEvento, Toast, moverEvento } from '@/components/organizacao/pecas'
import { useOrganizacao } from '@/components/organizacao/useOrganizacao'
import { useHideValues } from '@/contexts/HideValuesContext'
import { DIAS, MESES, aconteceEm, deDia, diaPorExtenso, hojeDia, horaDe, ocorrencias, somarDias, somarMeses, type Evento } from '@/lib/organizacao'

const MAX_NO_DIA = 3

export default function AgendaPage() {
  const { maskTexto } = useHideValues()
  const org = useOrganizacao(['eventos'])
  const { hoje, eventos } = org
  const [mes, setMes] = useState(() => hojeDia().slice(0, 7))
  const [dia, setDia] = useState(hojeDia)
  const [aberto, setAberto] = useState<Evento | null | undefined>(undefined) // undefined = fechado, null = novo
  const [arrastando, setArrastando] = useState<Evento | null>(null)
  const [alvo, setAlvo] = useState<string | null>(null)

  const primeiro = `${mes}-01`
  const grade = useMemo(() => {
    const ultimo = somarDias(somarMeses(primeiro, 1), -1)
    const inicio = somarDias(primeiro, -deDia(primeiro).getDay())
    const fim = somarDias(ultimo, 6 - deDia(ultimo).getDay())
    const lista = ocorrencias(eventos, inicio, fim)
    const dias: { dia: string; itens: typeof lista }[] = []
    for (let d = inicio; d <= fim; d = somarDias(d, 1)) dias.push({ dia: d, itens: lista.filter(o => aconteceEm(o, d)) })
    return dias
  }, [eventos, primeiro])

  if (!org.liberado) return null

  const noMes = new Set(grade.filter(g => g.dia.startsWith(mes)).flatMap(g => g.itens.map(o => o.chave))).size
  const doDia = grade.find(g => g.dia === dia)?.itens ?? []
  const cor = (e: Evento) => org.projetoDe(e.projeto_id)?.cor ?? 'var(--color-primary)'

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
          <div className="agenda-nav">
            <button type="button" className="month-btn" onClick={() => irPara(somarMeses(primeiro, -1).slice(0, 7))} aria-label="Mês anterior"><ChevronLeft size={16} /></button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => irPara(hoje.slice(0, 7))}>Hoje</button>
            <button type="button" className="month-btn" onClick={() => irPara(somarMeses(primeiro, 1).slice(0, 7))} aria-label="Próximo mês"><ChevronRight size={16} /></button>
          </div>
          <button className="btn btn-primary" onClick={() => setAberto(null)}><Plus size={16} /> Novo</button>
        </div>
      </div>

      {org.carregando ? <Carregando /> : (
        <div className="agenda">
          <div className="nb-card agenda-mes">
            <div className="agenda-semana" aria-hidden="true">{DIAS.map(d => <span key={d}>{d.slice(0, 3)}</span>)}</div>
            <div className="agenda-grade">
              {grade.map(({ dia: d, itens }) => (
                <div
                  key={d}
                  className={`agenda-dia ${d.startsWith(mes) ? '' : 'is-fora'} ${d === hoje ? 'is-hoje' : ''} ${d === dia ? 'is-escolhido' : ''} ${alvo === d ? 'is-alvo' : ''}`}
                  onDragOver={e => { if (arrastando) { e.preventDefault(); setAlvo(d) } }}
                  onDrop={e => { e.preventDefault(); if (arrastando) moverEvento(org, arrastando, d); setArrastando(null); setAlvo(null) }}
                >
                  <button type="button" className="agenda-toque" aria-pressed={d === dia} onClick={() => setDia(d)}
                    aria-label={`${diaPorExtenso(d)}, ${itens.length === 1 ? '1 compromisso' : `${itens.length} compromissos`}`} />
                  <b>{deDia(d).getDate()}</b>
                  <span className="agenda-pontos">{itens.slice(0, MAX_NO_DIA).map(o => <i key={o.chave} style={{ background: cor(o.evento) }} />)}</span>
                  {itens.slice(0, MAX_NO_DIA).map(o => (
                    <button
                      key={o.chave} type="button" className="agenda-item" style={{ '--cor': cor(o.evento) } as React.CSSProperties}
                      draggable={o.evento.recorrencia === 'unico'} onClick={() => { setDia(d); setAberto(o.evento) }}
                      onDragStart={e => { e.dataTransfer.setData('text/plain', o.evento.id); setArrastando(o.evento) }}
                      onDragEnd={() => { setArrastando(null); setAlvo(null) }}
                    >
                      {o.inicio.slice(0, 10) === d && <time>{horaDe(o.inicio)}</time>}<span>{maskTexto(o.evento.titulo)}</span>
                    </button>
                  ))}
                  {itens.length > MAX_NO_DIA && <small className="agenda-mais">mais {itens.length - MAX_NO_DIA}</small>}
                </div>
              ))}
            </div>
          </div>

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
