'use client'
import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { supabase, sessao } from '@/lib/supabase'
import type { ViewType } from '@/lib/database.types'

type User = {
  id: string
  email: string
  dono: 'eu' | 'esposa'
  nome: string
}

type AuthContextType = {
  user: User | null
  loading: boolean
  currentView: ViewType
  setCurrentView: (view: ViewType) => void
  signInAs: (dono: 'eu' | 'esposa', inputSenha?: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  updateNome: (nome: string) => Promise<void>
  updateSenha: (novaSenha: string) => Promise<{ error: string | null }>
  /** a senha atual e fraca: o layout exige a troca antes de continuar */
  senhaFraca: boolean
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  currentView: 'eu',
  setCurrentView: () => {},
  signInAs: async () => ({ error: null }),
  signOut: async () => {},
  updateNome: async () => {},
  updateSenha: async () => ({ error: null }),
  senhaFraca: false,
})

const EMAILS = { eu: 'eu@meufinanceiro.com', esposa: 'esposa@meufinanceiro.com' } as const

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser]               = useState<User | null>(null)
  const [loading, setLoading]         = useState(true)
  const [currentView, setCurrentView] = useState<ViewType>('eu')
  const [senhaFraca, setSenhaFraca] = useState(false)

  useEffect(() => {
    setSenhaFraca(sessao.senhaFraca())
    // Sessao salva neste aparelho: usuario + token emitido pelo servidor.
    const salvo = sessao.usuario()
    if (salvo && sessao.token()) {
      loadUserProfile(salvo)
    } else {
      sessao.limpar()
      setLoading(false)
    }
  }, [])

  // Confere o perfil no banco (o nome pode ter mudado em outro aparelho).
  // Se a sessao expirou, o cliente de dados limpa tudo e leva ao login.
  // Se o banco nao respondeu, segue com o que esta salvo: o layout mostra
  // o aviso de conexao em vez de derrubar o login.
  async function loadUserProfile(salvo: User) {
    const { data: perfil, status } = await supabase
      .from('perfis')
      .select('id, dono, nome, avatar_url, updated_at')
      .eq('dono', salvo.dono)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (status === 401) {
      setUser(null)
      setLoading(false)
      return
    }

    const u: User = { ...salvo, id: perfil?.id || salvo.id, nome: perfil?.nome || salvo.nome }
    setUser(u)
    setCurrentView(u.dono as ViewType)
    sessao.salvar(u)
    setLoading(false)
  }

  // A senha e conferida no servidor. No primeiro acesso de um perfil, a
  // senha digitada passa a ser a senha dele.
  const signInAs = async (dono: 'eu' | 'esposa', inputSenha?: string) => {
    const r = await supabase.auth.entrar(dono, inputSenha ?? '')
    if (r.erro !== null) return { error: r.erro }

    const u: User = { ...r.usuario, email: EMAILS[dono] }
    sessao.salvar(u, r.token)
    sessao.marcarSenhaFraca(r.senhaFraca)
    setSenhaFraca(r.senhaFraca)
    setUser(u)
    setCurrentView(dono)
    return { error: null }
  }

  const signOut = async () => {
    sessao.limpar()
    setSenhaFraca(false)
    setUser(null)
  }

  const updateNome = async (nome: string) => {
    if (!user) return
    const updated = { ...user, nome }
    setUser(updated)
    sessao.salvar(updated)

    const { error } = await supabase.from('perfis').upsert(
      {
        id: user.id,
        dono: user.dono,
        nome,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    )
    if (error) console.error('Erro ao atualizar nome:', error)
  }

  const updateSenha = async (novaSenha: string) => {
    if (!user) return { error: 'Usuário não autenticado' }
    const r = await supabase.auth.trocarSenha(novaSenha)
    if (r.error || !r.token) return { error: r.error ?? 'Erro ao salvar senha' }
    // o servidor devolve um token novo, ja com a senha forte
    sessao.salvar(user, r.token)
    sessao.marcarSenhaFraca(false)
    setSenhaFraca(false)
    return { error: null }
  }

  return (
    <AuthContext.Provider value={{ user, loading, currentView, setCurrentView, signInAs, updateNome, updateSenha, signOut, senhaFraca }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
