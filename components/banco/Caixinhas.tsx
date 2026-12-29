'use client'
import { useMemo, useState } from 'react'
import { ChevronDown, PiggyBank } from 'lucide-react'
import { DotPattern } from '@/components/ui/dot-pattern'
import { useHideValues } from '@/contexts/HideValuesContext'
import { type Investimento, type Movimento, ehCaixinha, nomeMes, partesValor } from '@/lib/banco'

// Dinheiro guardado no Nubank. A Pluggy entrega cada aplicacao separada e sem
// o nome da caixinha, entao o que da para agrupar e quanto cada uma rende.
// Cada bloco da barra e uma aplicacao, do tamanho do valor dela.

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const soma = <T,>(l: T[], f: (x: T) => number) => l.reduce((s, x) => s + f(x), 0)
const dia = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'America/Sao_Paulo' }).replace(/\./g, '').replace(/ de /g, ' ') : 'sem data'
const rendeu = (i: Investimento) => (i.aplicado === null ? 0 : i.saldo - i.aplicado)

export default function Caixinhas({ itens, movs, mes }: { itens: Investimento[]; movs: Movimento[] | null; mes: string }) {
  const { hidden, mask, maskPct } = useHideValues()
  const [sel, setSel] = useState<string | null>(null)

  const grupos = useMemo(() => {
    const mapa = new Map<string, Investimento[]>()
    for (const i of [...itens].sort((a, b) => b.saldo - a.saldo)) {
      const chave = i.taxa ? `${i.taxa}|${i.indexador ?? ''}` : 'outros'
      mapa.set(chave, [...(mapa.get(chave) ?? []), i])
    }
    return [...mapa.values()].sort((a, b) => soma(b, i => i.saldo) - soma(a, i => i.saldo))
  }, [itens])

  const total = soma(itens, i => i.saldo)
  const bruto = soma(itens, i => i.bruto ?? i.saldo)
  const livre = soma(itens, i => i.resgatavel ?? i.saldo)
  const preso = Math.max(0, total - livre)
  const guardou = movs && soma(movs.filter(m => ehCaixinha(m) && m.valor < 0), m => -m.valor)
  const tirou = movs && soma(movs.filter(m => ehCaixinha(m) && m.valor > 0), m => m.valor)
  const escolhido = itens.find(i => i.id === sel) ?? null
  const { inteiro, centavos } = partesValor(total)
  const nomeTaxa = (i: Investimento) => (i.taxa ? `${maskPct(`${i.taxa.toLocaleString('pt-BR')}%`)} do ${i.indexador ?? 'CDI'}` : 'Outras aplicações')
  const quantas = (n: number) => `${n} ${n === 1 ? 'aplicação' : 'aplicações'}`

  return (
    <section className="nb-caixa has-dots reveal" style={{ '--reveal-i': 1 } as React.CSSProperties}>
      <DotPattern color="rgba(255,255,255,0.5)" opacity={0.22} size={20} fade="right" />
      <div className="nb-caixa-topo">
        <span className="nb-caixa-icone"><PiggyBank size={20} /></span>
        <span><b>Caixinhas</b><small>{itens.length ? quantas(itens.length) : 'nada guardado agora'}</small></span>
      </div>

      <div className="nb-caixa-total">{hidden ? 'R$ ••••' : <>{inteiro}<small>{centavos}</small></>}</div>
      <p className="nb-caixa-sub">Já sem imposto. Bruto: {mask(brl(bruto))}</p>

      {itens.length > 0 && (
        <>
          <div className="nb-caixa-blocos" role="group" aria-label="Aplicações, do tamanho do valor de cada uma">
            {grupos.flatMap((g, gi) => g.map(i => (
              <button
                key={i.id} type="button" className={`tom-${Math.min(gi, 2)} ${sel === i.id ? 'is-ativo' : ''}`}
                // com o olho fechado todos ficam iguais: o tamanho tambem conta quanto tem
                style={{ flexGrow: hidden ? 1 : Math.max(i.saldo / total, 0.001) * 100 }}
                aria-pressed={sel === i.id}
                aria-label={`${mask(brl(i.saldo))}, guardado em ${dia(i.data)}`}
                onClick={() => setSel(s => (s === i.id ? null : i.id))}
              />
            )))}
          </div>
          <p className="nb-caixa-dica" aria-live="polite">
            {escolhido
              ? <><b>{mask(brl(escolhido.saldo))}</b> · guardado em {dia(escolhido.data)} · rendeu {mask(brl(rendeu(escolhido)))}</>
              : 'Cada bloco é uma aplicação. Toque para ver.'}
          </p>

          <div className="nb-caixa-nums">
            <div><small>Rendeu até agora</small><b className="is-bom">{hidden ? 'R$ ••••' : `+ ${brl(soma(itens, rendeu))}`}</b></div>
            <div><small>Livre para resgatar</small><b>{mask(brl(livre))}</b></div>
            {preso >= 0.01 && <div><small>Preso por enquanto</small><b>{mask(brl(preso))}</b></div>}
          </div>

          {grupos.map((g, gi) => (
            <details key={g[0].id} className="nb-caixa-grupo">
              <summary>
                <i className={`tom-${Math.min(gi, 2)}`} />
                <span><b>{g[0].taxa ? `Rende ${nomeTaxa(g[0])}` : nomeTaxa(g[0])}</b><small>{quantas(g.length)}</small></span>
                <strong>{mask(brl(soma(g, i => i.saldo)))}</strong>
                <ChevronDown size={16} />
              </summary>
              {g.map(i => (
                <div key={i.id} className="nb-caixa-linha">
                  <span>{dia(i.data)}<small>rendeu {mask(brl(rendeu(i)))}</small></span>
                  <b>{mask(brl(i.saldo))}</b>
                </div>
              ))}
            </details>
          ))}
        </>
      )}

      {guardou !== null && tirou !== null && (guardou > 0 || tirou > 0) && (
        <p className="nb-caixa-mes">
          Em {nomeMes(mes).toLowerCase()}: guardou <b>{mask(brl(guardou))}</b> e resgatou <b>{mask(brl(tirou))}</b>
        </p>
      )}
    </section>
  )
}
