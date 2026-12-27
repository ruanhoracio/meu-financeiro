'use client'
import { useState } from 'react'
import { Check, CheckCircle2, ChevronDown, CreditCard, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { formatCurrency } from '@/lib/utils'
import type { Categoria, Lancamento } from '@/lib/database.types'

const NOMES: Record<string, string> = { eu: 'Ruan', esposa: 'Karol', conjunto: 'Conjunto' }

/**
 * Fatura do mes dentro do Dashboard (aba "Com cartao de credito").
 * Substitui a antiga tela Cartao de Credito: ver as compras, marcar a fatura
 * como paga e remover uma compra.
 */
export default function FaturaDashboard({ compras, categorias, nomeMes, mes, ano, mask, maskTexto, aoMudar }: {
  compras: Lancamento[]
  categorias: Categoria[]
  nomeMes: string
  mes: number
  ano: number
  mask: (v: string) => string; maskTexto: (v: string) => string
  aoMudar: () => void
}) {
  const [aberta, setAberta] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const donos = ['eu', 'esposa', 'conjunto'].filter(d => compras.some(c => c.dono === d))

  async function pagar(dono: string) {
    if (!confirm(`Marcar a fatura de ${NOMES[dono]} de ${nomeMes} como paga?`)) return
    const { error } = await supabase.from('lancamentos').update({ status: 'pago' })
      .eq('mes', mes).eq('ano', ano).eq('dono', dono).eq('origem', 'cartao')
    setErro(error ? 'Não consegui marcar como paga. Tente de novo.' : null)
    if (!error) aoMudar()
  }

  async function remover(c: Lancamento) {
    if (!confirm(`Remover "${maskTexto(c.descricao || 'compra')}" (${mask(formatCurrency(Number(c.valor)))})? Ela não volta sozinha.`)) return
    const { error } = await supabase.from('lancamentos').delete().eq('id', c.id)
    setErro(error ? 'Não consegui remover. Tente de novo.' : null)
    if (!error) aoMudar()
  }

  return (
    <div className="card card-p fatura-dash">
      <div className="fatura-dash-titulo"><CreditCard size={17} /> Cartão de crédito em {nomeMes}</div>
      {erro && <div className="nb-aviso is-erro" role="alert">{erro}</div>}
      {donos.length === 0 && <p className="fatura-dash-vazio">Nenhuma compra no cartão neste mês.</p>}

      {donos.map(dono => {
        const itens = compras.filter(c => c.dono === dono)
        const total = itens.reduce((s, c) => s + Number(c.valor), 0)
        const paga = itens.every(c => c.status === 'pago')
        const mostrar = aberta === dono
        return (
          <div key={dono} className="fatura-dash-dono">
            <div className="fatura-dash-linha">
              <button
                className="fatura-dash-abrir" aria-expanded={mostrar}
                onClick={() => setAberta(mostrar ? null : dono)}
              >
                <ChevronDown size={16} style={{ transform: mostrar ? 'rotate(180deg)' : undefined }} />
                <b>{NOMES[dono]}</b>
                <small>{itens.length} {itens.length === 1 ? 'compra' : 'compras'}</small>
              </button>
              <strong>{mask(formatCurrency(total))}</strong>
              {paga
                ? <span className="fatura-dash-paga"><Check size={14} /> Paga</span>
                : <button className="btn btn-secondary btn-sm" onClick={() => pagar(dono)}><CheckCircle2 size={14} /> Marcar como paga</button>}
            </div>

            {mostrar && (
              <ul className="fatura-dash-lista">
                {itens.map(c => {
                  const cat = categorias.find(k => k.id === c.categoria_id)
                  return (
                    <li key={c.id}>
                      <span>
                        {maskTexto(c.descricao || 'Compra')}
                        <small>{cat ? `${cat.icone} ${cat.nome}` : '📦 Sem categoria'}</small>
                      </span>
                      <b>{mask(formatCurrency(Number(c.valor)))}</b>
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => remover(c)} aria-label={`Remover ${c.descricao || 'compra'}`}>
                        <Trash2 size={13} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}
