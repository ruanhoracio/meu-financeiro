'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { supabase, senhaForte } from '@/lib/supabase'
import { ArrowLeft, ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { Logo } from '@/components/Marca'
import { DotPattern } from '@/components/ui/dot-pattern'

type Dono = 'eu' | 'esposa'
const PERFIS: { dono: Dono; nome: string }[] = [{ dono: 'eu', nome: 'Ruan' }, { dono: 'esposa', nome: 'Karol' }]

function saudacao() {
  const h = new Date().getHours()
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

/** Foto do perfil; sem foto, a inicial do nome. */
function Foto({ dono, nome }: { dono: Dono; nome: string }) {
  const [falhou, setFalhou] = useState(false)
  return (
    <span className="entrada-foto">
      {falhou ? <b>{nome[0]}</b> : <img src={`/api/avatar/${dono}`} alt="" onError={() => setFalhou(true)} />}
    </span>
  )
}

export default function LoginPage() {
  const { signInAs, user, loading } = useAuth()
  const router = useRouter()
  const [selectedDono, setSelectedDono] = useState<'eu' | 'esposa' | null>(null)
  const [senhaInput, setSenhaInput] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loggingIn, setLoggingIn] = useState(false)
  const [error, setError] = useState('')
  // Perfil sem senha ainda (primeiro acesso): a senha digitada vira a senha.
  const [temSenha, setTemSenha] = useState<{ eu: boolean; esposa: boolean } | null>(null)

  useEffect(() => {
    supabase.auth.estado().then(setTemSenha)
  }, [])

  useEffect(() => {
    if (!loading && user) router.replace('/dashboard')
  }, [user, loading, router])

  const openPasswordModal = (dono: 'eu' | 'esposa') => {
    setSelectedDono(dono)
    setSenhaInput('')
    setError('')
  }

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!selectedDono) return
    if (!senhaInput.trim()) {
      setError('Por favor, digite sua senha de acesso.')
      return
    }
    if (criando && !senhaForte(senhaInput.trim())) {
      setError('A senha precisa ter pelo menos 8 caracteres, com letras e números.')
      return
    }

    setLoggingIn(true)
    setError('')
    const { error: err } = await signInAs(selectedDono, senhaInput.trim())
    setLoggingIn(false)

    if (err) {
      setError(err)
      setSenhaInput('') // a proxima tentativa comeca do zero
    } else {
      router.push('/dashboard')
    }
  }

  const criando = !!selectedDono && temSenha !== null && !temSenha[selectedDono]

  const perfil = PERFIS.find(p => p.dono === selectedDono)

  // luz que segue o cursor nos cartoes
  const iluminar = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
  }

  return (
    <main className="entrada">
      <div className="entrada-aurora" aria-hidden="true"><i /><i /><i /></div>
      <DotPattern color="rgba(255,255,255,0.5)" opacity={0.3} size={24} fade="center" />
      <svg className="entrada-arcos" viewBox="0 0 100 100" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="17" strokeLinecap="round">
          <path d="M17 76V56a16.5 16.5 0 0 1 33 0" />
          <path d="M50 76V40a16.5 16.5 0 0 1 33 0V76" />
        </g>
      </svg>

      <div className="entrada-conteudo">
        <Logo altura={46} />

        {!perfil ? (
          <section key="perfis" className="entrada-passo">
            <h1>{saudacao()}<span>Quem vai entrar?</span></h1>
            <div className="entrada-perfis">
              {PERFIS.map(p => (
                <button
                  key={p.dono} id={`btn-login-${p.dono}`} className="entrada-perfil"
                  onClick={() => openPasswordModal(p.dono)} onPointerMove={iluminar}
                >
                  <Foto dono={p.dono} nome={p.nome} />
                  <strong>{p.nome}</strong>
                  <span className="entrada-ir">Entrar <ArrowRight size={15} /></span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <section key="senha" className="entrada-passo">
            <Foto dono={perfil.dono} nome={perfil.nome} />
            <h1 className="is-menor">Oi, {perfil.nome}<span>
              {criando ? 'Crie uma senha com 8 ou mais caracteres, letras e números.' : 'Digite sua senha para continuar.'}
            </span></h1>

            <form onSubmit={handleLogin} className="entrada-form">
              <input type="text" name="username" autoComplete="username" value={perfil.nome} readOnly hidden />
              <div className={`entrada-campo ${error ? 'is-erro' : ''}`}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  aria-label={criando ? 'Nova senha' : 'Senha'} aria-invalid={!!error}
                  autoComplete={criando ? 'new-password' : 'current-password'}
                  placeholder={criando ? 'Escolha uma senha' : 'Sua senha'}
                  value={senhaInput} onChange={e => { setSenhaInput(e.target.value); setError('') }}
                  autoFocus
                />
                <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Esconder senha' : 'Mostrar senha'}>
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
              {error && <p className="entrada-erro" role="alert">{error}</p>}
              <button type="submit" className="btn btn-primary entrada-entrar" disabled={loggingIn || !senhaInput.trim()}>
                {loggingIn ? 'Entrando…' : criando ? 'Criar senha e entrar' : 'Entrar'}
                {!loggingIn && <ArrowRight size={18} />}
              </button>
              <button type="button" className="entrada-voltar" onClick={() => setSelectedDono(null)}>
                <ArrowLeft size={15} /> Trocar de perfil
              </button>
            </form>
          </section>
        )}
      </div>

      <p className="entrada-rodape"><ShieldCheck size={15} /> Protegido por senha</p>
    </main>
  )
}
