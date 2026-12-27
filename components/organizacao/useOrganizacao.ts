'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { hojeDia, paraDia, proximaOcorrencia, rotuloDia, type Evento, type Nota, type Projeto, type Tarefa } from '@/lib/organizacao'
import type { Conteudo, Entrega, LinkUtil, Video } from '@/lib/trabalho'

type Dados = {
  projetos: Projeto[]; tarefas: Tarefa[]; eventos: Evento[]; notas: Nota[]
  videos: Video[]; entregas: Entrega[]; conteudos: Conteudo[]; links: LinkUtil[]
}
type Parte = Exclude<keyof Dados, 'projetos'>
type Resultado = { data: any; error: { message: string } | null }

const VAZIO: Dados = { projetos: [], tarefas: [], eventos: [], notas: [], videos: [], entregas: [], conteudos: [], links: [] }
const LEITURA: Record<keyof Dados, { tabela: string; ordem: string; crescente: boolean }> = {
  projetos: { tabela: 'projetos', ordem: 'nome', crescente: true },
  tarefas: { tabela: 'tarefas', ordem: 'criado_em', crescente: false },
  eventos: { tabela: 'eventos', ordem: 'inicio', crescente: true },
  notas: { tabela: 'notas', ordem: 'atualizado_em', crescente: false },
  videos: { tabela: 'videos', ordem: 'criado_em', crescente: false },
  entregas: { tabela: 'entregas_mensais', ordem: 'criado_em', crescente: true },
  conteudos: { tabela: 'conteudos', ordem: 'data', crescente: true },
  links: { tabela: 'links', ordem: 'ordem', crescente: true },
}

/**
 * Dados de Meu dia e Trabalho. Estas telas sao so do Ruan: quem recusa de
 * verdade e a API; aqui o outro perfil so volta para as financas.
 */
export function useOrganizacao(partes: Parte[]) {
  const { user, loading } = useAuth()
  const router = useRouter()
  const liberado = user?.dono === 'eu'
  const quais = partes.join(',')

  const [dados, setDados] = useState<Dados>(VAZIO)
  const [carregando, setCarregando] = useState(true)
  const [hoje, setHoje] = useState(hojeDia)
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null)

  useEffect(() => {
    if (loading) return
    if (!user) router.push('/login')
    else if (!liberado) router.replace('/dashboard')
  }, [user, loading, liberado, router])

  const avisar = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'success') => setToast({ msg, type }), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast])

  const recarregar = useCallback(async () => {
    setHoje(hojeDia())
    const ler = ['projetos', ...quais.split(',')] as (keyof Dados)[]
    const lidos: Resultado[] = await Promise.all(ler.map(parte => {
      const { tabela, ordem, crescente } = LEITURA[parte]
      return supabase.from(tabela).select('*').order(ordem, { ascending: crescente })
    }))
    // se uma leitura falhar, fica na tela o que ja estava nela
    setDados(d => ({ ...d, ...Object.fromEntries(ler.flatMap((parte, i) => (lidos[i].data ? [[parte, lidos[i].data]] : []))) }))
    const falha = lidos.find(r => r.error)
    if (falha) avisar('Não consegui carregar tudo. Confira a conexão.', 'error')
    setCarregando(false)
  }, [quais, avisar])

  // recarrega ao voltar para o app: pega a virada do dia e o que mudou em outro aparelho
  useEffect(() => {
    if (!liberado) return
    recarregar()
    const voltou = () => { if (document.visibilityState === 'visible') recarregar() }
    document.addEventListener('visibilitychange', voltou)
    return () => document.removeEventListener('visibilitychange', voltou)
  }, [liberado, recarregar])

  /** Grava, avisa e recarrega. Devolve se deu certo. */
  const gravar = useCallback(async (pedido: PromiseLike<Resultado>, msg?: string): Promise<boolean> => {
    const { error } = await pedido
    if (error) avisar('Não salvou: ' + error.message, 'error')
    else if (msg) avisar(msg)
    await recarregar()
    return !error
  }, [avisar, recarregar])

  /** Muda so na tela, para a resposta ao toque ser imediata. */
  const mexer = useCallback((parte: keyof Dados, id: string, mudanca: Record<string, unknown>) => {
    setDados(d => ({ ...d, [parte]: (d[parte] as { id: string }[]).map(x => (x.id === id ? { ...x, ...mudanca } : x)) }))
  }, [])

  /** Marca ou desmarca. A que se repete vai para a proxima data em vez de sumir. */
  const concluir = useCallback(async (t: Tarefa) => {
    const feita = t.status === 'concluida'
    let mudanca: Partial<Tarefa>
    let msg: string | undefined
    if (!feita && t.recorrencia) {
      const prazo = proximaOcorrencia(t.prazo ?? hoje, t.recorrencia, hoje)
      mudanca = { prazo, concluida_em: new Date().toISOString() } // so para contar em "feitas hoje"
      msg = `Feita! A próxima é ${rotuloDia(prazo, hoje).toLowerCase()}.`
    } else {
      mudanca = { status: feita ? 'aberta' : 'concluida', concluida_em: feita ? null : new Date().toISOString() }
    }
    mexer('tarefas', t.id, mudanca)
    return gravar(supabase.from('tarefas').update(mudanca).eq('id', t.id), msg)
  }, [gravar, mexer, hoje])

  const { projetos } = dados

  const projetoDe = useMemo(() => {
    const mapa = new Map(projetos.map(p => [p.id, p]))
    return (id: string | null) => (id ? mapa.get(id) ?? null : null)
  }, [projetos])
  const projetosAtivos = useMemo(() => projetos.filter(p => p.ativo), [projetos])

  return {
    liberado, carregando, hoje, toast, avisar, recarregar, gravar, mexer, concluir,
    ...dados, projetosAtivos, projetoDe,
  }
}

export type Organizacao = ReturnType<typeof useOrganizacao>

export const feita = (t: Tarefa) => t.status === 'concluida' || t.status === 'cancelada'
/** Tarefa sem data vale para hoje. */
export const diaDaTarefa = (t: Tarefa, hoje: string) => t.prazo?.slice(0, 10) ?? hoje
export const feitaEm = (t: Tarefa) => (t.concluida_em ? paraDia(new Date(t.concluida_em)) : null)
