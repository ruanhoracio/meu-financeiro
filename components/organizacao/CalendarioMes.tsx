'use client'
import { useMemo, useState, type CSSProperties } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DIAS, deDia, diaPorExtenso, somarDias, somarMeses } from '@/lib/organizacao'

const MAX_NO_DIA = 3

export type ItemDoDia = { chave: string; titulo: string; hora: string | null; cor: string; arrastavel: boolean; abrir: () => void; mover: (dia: string) => void }

/** Primeiro e ultimo dia da grade de um mes ('YYYY-MM'), em semanas cheias. */
export function limitesDaGrade(mes: string): [string, string] {
  const primeiro = `${mes}-01`
  const ultimo = somarDias(somarMeses(primeiro, 1), -1)
  return [somarDias(primeiro, -deDia(primeiro).getDay()), somarDias(ultimo, 6 - deDia(ultimo).getDay())]
}

export const mudarMes = (mes: string, n: number) => somarMeses(`${mes}-01`, n).slice(0, 7)

export function NavMes({ mes, atual, irPara, rotulo = 'Hoje' }: { mes: string; atual: string; irPara: (mes: string) => void; rotulo?: string }) {
  return (
    <div className="agenda-nav">
      <button type="button" className="month-btn" onClick={() => irPara(mudarMes(mes, -1))} aria-label="Mês anterior"><ChevronLeft size={16} /></button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => irPara(atual)}>{rotulo}</button>
      <button type="button" className="month-btn" onClick={() => irPara(mudarMes(mes, 1))} aria-label="Próximo mês"><ChevronRight size={16} /></button>
    </div>
  )
}

/** Mes em grade. No celular cada dia mostra pontos; a lista do dia fica com quem usa. */
export default function CalendarioMes({ mes, dia, hoje, itensDe, escolher }: {
  mes: string; dia: string; hoje: string; itensDe: (dia: string) => ItemDoDia[]; escolher: (dia: string) => void
}) {
  const [arrastando, setArrastando] = useState<ItemDoDia | null>(null)
  const [alvo, setAlvo] = useState<string | null>(null)
  const dias = useMemo(() => {
    const [de, ate] = limitesDaGrade(mes)
    const lista: string[] = []
    for (let d = de; d <= ate; d = somarDias(d, 1)) lista.push(d)
    return lista
  }, [mes])

  return (
    <div className="nb-card agenda-mes">
      <div className="agenda-semana" aria-hidden="true">{DIAS.map(d => <span key={d}>{d.slice(0, 3)}</span>)}</div>
      <div className="agenda-grade">
        {dias.map(d => {
          const itens = itensDe(d)
          return (
            <div
              key={d}
              className={`agenda-dia ${d.startsWith(mes) ? '' : 'is-fora'} ${d === hoje ? 'is-hoje' : ''} ${d === dia ? 'is-escolhido' : ''} ${alvo === d ? 'is-alvo' : ''}`}
              onDragOver={e => { if (arrastando) { e.preventDefault(); setAlvo(d) } }}
              onDrop={e => { e.preventDefault(); arrastando?.mover(d); setArrastando(null); setAlvo(null) }}
            >
              <button type="button" className="agenda-toque" aria-pressed={d === dia} onClick={() => escolher(d)}
                aria-label={`${diaPorExtenso(d)}, ${itens.length === 1 ? '1 item' : `${itens.length} itens`}`} />
              <b>{deDia(d).getDate()}</b>
              <span className="agenda-pontos">{itens.slice(0, MAX_NO_DIA).map(i => <i key={i.chave} style={{ background: i.cor }} />)}</span>
              {itens.slice(0, MAX_NO_DIA).map(i => (
                <button
                  key={i.chave} type="button" className="agenda-item" style={{ '--cor': i.cor } as CSSProperties}
                  draggable={i.arrastavel} onClick={() => { escolher(d); i.abrir() }}
                  onDragStart={e => { e.dataTransfer.setData('text/plain', i.chave); setArrastando(i) }}
                  onDragEnd={() => { setArrastando(null); setAlvo(null) }}
                >
                  {i.hora && <time>{i.hora}</time>}<span>{i.titulo}</span>
                </button>
              ))}
              {itens.length > MAX_NO_DIA && <small className="agenda-mais">mais {itens.length - MAX_NO_DIA}</small>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
