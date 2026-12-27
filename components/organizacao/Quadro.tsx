'use client'
import { useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'

const POR_COLUNA = 12

type Coluna = { id: string; nome: string; cor: string }

/**
 * Colunas por etapa. No computador da para arrastar; as setas do cartao
 * fazem o mesmo no celular, onde as colunas correm para o lado.
 */
export default function Quadro<T extends { id: string }>({ colunas, itensDe, mover, novo, abrir, cartao }: {
  colunas: Coluna[]
  itensDe: (coluna: string) => T[]
  mover: (item: T, coluna: string) => void
  novo: (coluna: string) => void
  abrir: (item: T) => void
  cartao: (item: T) => ReactNode
}) {
  const [arrastando, setArrastando] = useState<{ item: T; de: string } | null>(null)
  const [alvo, setAlvo] = useState<string | null>(null)
  const [quantos, setQuantos] = useState<Record<string, number>>({})
  const largar = () => { setArrastando(null); setAlvo(null) }

  return (
    <div className="quadro" style={{ '--colunas': colunas.length } as React.CSSProperties}>
      {colunas.map((c, i) => {
        const itens = itensDe(c.id)
        const limite = quantos[c.id] ?? POR_COLUNA
        return (
          <section
            key={c.id} className={`quadro-coluna ${alvo === c.id ? 'is-alvo' : ''}`} aria-label={c.nome}
            onDragOver={e => { if (arrastando) { e.preventDefault(); setAlvo(c.id) } }}
            onDrop={e => { e.preventDefault(); if (arrastando && arrastando.de !== c.id) mover(arrastando.item, c.id); largar() }}
          >
            <div className="quadro-topo">
              <i className="org-cor" style={{ background: c.cor }} /><h3>{c.nome}</h3><small>{itens.length}</small>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => novo(c.id)} aria-label={`Novo em ${c.nome}`}><Plus size={16} /></button>
            </div>
            {itens.slice(0, limite).map(item => (
              <div key={item.id} className="quadro-cartao" draggable onDragEnd={largar}
                onDragStart={e => { e.dataTransfer.setData('text/plain', item.id); setArrastando({ item, de: c.id }) }}>
                <button type="button" className="quadro-abrir" onClick={() => abrir(item)}>{cartao(item)}</button>
                <div className="quadro-mover">
                  {i > 0 && <button type="button" onClick={() => mover(item, colunas[i - 1].id)} aria-label={`Voltar para ${colunas[i - 1].nome}`}><ChevronLeft size={16} /></button>}
                  {i < colunas.length - 1 && <button type="button" onClick={() => mover(item, colunas[i + 1].id)}>{colunas[i + 1].nome}<ChevronRight size={16} /></button>}
                </div>
              </div>
            ))}
            {itens.length === 0 && <p className="quadro-vazio">Vazio</p>}
            {itens.length > limite && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuantos(q => ({ ...q, [c.id]: limite + 24 }))}>Mostrar mais ({itens.length - limite})</button>
            )}
          </section>
        )
      })}
    </div>
  )
}
