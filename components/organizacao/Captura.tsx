'use client'
import { useMemo, useState } from 'react'
import { ArrowRight, CalendarDays, ListChecks, StickyNote } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useHideValues } from '@/contexts/HideValuesContext'
import { fimPadrao, horaDe, interpretar, rotuloDia, rotuloRepeticao } from '@/lib/organizacao'
import type { Organizacao } from './useOrganizacao'

type Tipo = 'tarefa' | 'evento' | 'nota'
const TIPOS = [
  { tipo: 'tarefa' as const, nome: 'Tarefa', Icone: ListChecks },
  { tipo: 'evento' as const, nome: 'Agenda', Icone: CalendarDays },
  { tipo: 'nota' as const, nome: 'Nota', Icone: StickyNote },
]

/**
 * Uma linha so: o app entende dia, hora, repeticao, #cliente e prioridade.
 * Com hora marcada vai para a agenda; sem hora vira tarefa. Tudo aqui no
 * aparelho, sem mandar o texto para nenhuma IA.
 */
export default function Captura({ org, soTarefa, diaPadrao, projetoPadrao }: {
  org: Organizacao; soTarefa?: boolean; diaPadrao?: string; projetoPadrao?: string
}) {
  const { maskTexto } = useHideValues()
  const [texto, setTexto] = useState('')
  const [escolhido, setEscolhido] = useState<Tipo | null>(null)
  const [salvando, setSalvando] = useState(false)

  const nota = /^\s*(?:nota|anotar)\s*:\s*/i
  const lido = useMemo(() => interpretar(texto, org.projetosAtivos, org.hoje), [texto, org.projetosAtivos, org.hoje])
  // a agenda so repete por semana ou por mes, num dia
  const rec = lido.recorrencia
  const repeteNaAgenda = !rec || rec === 'semanal' || rec === 'mensal' || !(rec === 'diaria' || rec.includes(','))
  const sugerido: Tipo = nota.test(texto) ? 'nota' : horaDe(lido.prazo) && repeteNaAgenda ? 'evento' : 'tarefa'
  const tipo: Tipo = soTarefa ? 'tarefa' : escolhido === 'evento' && !repeteNaAgenda ? 'tarefa' : escolhido ?? sugerido
  const projetoId = lido.projetoId ?? projetoPadrao ?? null
  const projeto = org.projetoDe(projetoId)
  const pode = tipo === 'nota' ? !!texto.replace(nota, '').trim() : !!lido.titulo

  const prazo = lido.prazo ?? diaPadrao ?? org.hoje
  const inicio = horaDe(prazo) ? prazo : `${prazo}T09:00`

  async function salvar() {
    if (!pode || salvando) return
    setSalvando(true)
    const pedido = tipo === 'nota'
      ? supabase.from('notas').insert({ conteudo: texto.replace(nota, '').trim(), tags: [] })
      : tipo === 'evento'
        ? supabase.from('eventos').insert({
            titulo: lido.titulo, inicio, fim: fimPadrao(inicio), projeto_id: projetoId, origem: 'web',
            recorrencia: !rec ? 'unico' : rec === 'mensal' ? 'mensal' : 'semanal',
          })
        : supabase.from('tarefas').insert({
            titulo: lido.titulo, prazo, prioridade: lido.prioridade ?? 'media', projeto_id: projetoId,
            etiquetas: lido.etiquetas, recorrencia: rec,
          })
    const certo = await org.gravar(pedido, tipo === 'nota' ? 'Nota salva.' : tipo === 'evento' ? 'Está na agenda.' : 'Tarefa criada.')
    setSalvando(false)
    if (certo) { setTexto(''); setEscolhido(null) }
  }

  const quando = tipo === 'evento' ? inicio : prazo
  return (
    <form className="captura" onSubmit={e => { e.preventDefault(); salvar() }}>
      <div className="captura-linha">
        <input
          value={texto} onChange={e => setTexto(e.target.value)} aria-label="Adicionar rápido" autoComplete="off" enterKeyHint="done"
          placeholder={soTarefa ? 'Ligar pro cliente amanhã p1' : 'Reunião sexta 14h'}
        />
        <button type="submit" className="btn btn-primary btn-icon" disabled={!pode || salvando} aria-label="Adicionar"><ArrowRight size={18} /></button>
      </div>
      {texto.trim() && (
        <div className="captura-leitura">
          {!soTarefa && TIPOS.map(({ tipo: t, nome, Icone }) => (
            <button key={t} type="button" aria-pressed={tipo === t} disabled={t === 'evento' && !repeteNaAgenda} onClick={() => setEscolhido(t)}><Icone size={13} />{nome}</button>
          ))}
          {tipo !== 'nota' && (
            <span>
              {[
                `${rotuloDia(quando, org.hoje)}${horaDe(quando) ? ` ${horaDe(quando)}` : ''}`,
                rotuloRepeticao(rec)?.toLowerCase(),
                tipo === 'tarefa' && lido.prioridade && `prioridade ${lido.prioridade === 'media' ? 'média' : lido.prioridade}`,
                projeto && maskTexto(projeto.nome),
              ].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>
      )}
    </form>
  )
}
