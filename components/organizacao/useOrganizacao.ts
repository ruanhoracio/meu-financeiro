'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { hojeDia, paraDia, proximaOcorrencia, rotuloDia, type Evento, type Nota, type Projeto, type Tarefa } from '@/lib/organizacao'

type Parte = 'tarefas' | 'eventos' | 'notas'
type Resultado = { data: any; error: { message: string } | null }

/**
 * Dados de Hoje, Tarefas, Agenda e Notas. Estas telas sao so do Ruan: quem
 * recusa de verdade e a API; aqui o outro perfil so volta para as financas.
 */
export function useOrganizacao(partes: Parte[]) {
  const { user, loading } = useAuth()
  const router = useRouter()
  const liberado = user?.dono === 'eu'
  const quais = partes.join(',')

  const [projetos, setProjetos] = useState<Projeto[]>([])
  const [tarefas, setTarefas] = useState<Tarefa[]>([])
  const [eventos, setEventos] = useState<Evento[]>([])
  const [notas, setNotas] = useState<Nota[]>([])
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
    const quer = quais.split(',')
    const [p, t, e, n]: (Resultado | null)[] = await Promise.all([
      supabase.from('projetos').select('*').order('nome'),
      quer.includes('tarefas') ? supabase.from('tarefas').select('*').order('criado_em', { ascending: false }) : null,
      quer.includes('eventos') ? supabase.from('eventos').select('*').order('inicio') : null,
      quer.includes('notas') ? supabase.from('notas').select('*').order('atualizado_em', { ascending: false }) : null,
    ])
    // se uma leitura falhar, fica na tela o que ja estava nela
    if (p?.data) setProjetos(p.data)
    if (t?.data) setTarefas(t.data)
    if (e?.data) setEventos(e.data)
    if (n?.data) setNotas(n.data)
    const falha = [p, t, e, n].find(r => r?.error)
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
    setTarefas(lista => lista.map(x => (x.id === t.id ? { ...x, ...mudanca } : x)))
    return gravar(supabase.from('tarefas').update(mudanca).eq('id', t.id), msg)
  }, [gravar, hoje])

  const projetoDe = useMemo(() => {
    const mapa = new Map(projetos.map(p => [p.id, p]))
    return (id: string | null) => (id ? mapa.get(id) ?? null : null)
  }, [projetos])
  const projetosAtivos = useMemo(() => projetos.filter(p => p.ativo), [projetos])

  return {
    liberado, carregando, hoje, toast, avisar, recarregar, gravar, concluir,
    projetos, projetosAtivos, projetoDe, tarefas, eventos, notas,
  }
}

export type Organizacao = ReturnType<typeof useOrganizacao>

export const feita = (t: Tarefa) => t.status === 'concluida' || t.status === 'cancelada'
/** Tarefa sem data vale para hoje. */
export const diaDaTarefa = (t: Tarefa, hoje: string) => t.prazo?.slice(0, 10) ?? hoje
export const feitaEm = (t: Tarefa) => (t.concluida_em ? paraDia(new Date(t.concluida_em)) : null)
