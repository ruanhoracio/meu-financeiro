'use client'
import { useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { senhaForte, SENHA_MIN } from '@/lib/supabase'
import { ShieldCheck, Check, Circle, Eye, EyeOff } from 'lucide-react'

// Cobre o app inteiro enquanto a senha do perfil for fraca (criada antes da
// regra de senha forte). So sai trocando a senha, ou saindo da conta.
export default function SenhaForteObrigatoria() {
  const { user, senhaFraca, updateSenha, signOut } = useAuth()
  const [nova, setNova] = useState('')
  const [repete, setRepete] = useState('')
  const [ver, setVer] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  if (!user || !senhaFraca) return null

  const regras = [
    { ok: nova.length >= SENHA_MIN, texto: `${SENHA_MIN} caracteres ou mais` },
    { ok: /[a-zA-Z]/.test(nova), texto: 'pelo menos uma letra' },
    { ok: /\d/.test(nova), texto: 'pelo menos um número' },
    { ok: nova.length > 0 && nova === repete, texto: 'as duas iguais' },
  ]
  const pronto = senhaForte(nova) && nova === repete

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!pronto) return
    setSalvando(true)
    setErro('')
    const { error } = await updateSenha(nova)
    setSalvando(false)
    if (error) setErro(error)
  }

  return (
    <div className="senha-forte" role="dialog" aria-modal="true" aria-labelledby="senha-forte-titulo">
      <form className="senha-forte-caixa" onSubmit={salvar}>
        <span className="senha-forte-icone"><ShieldCheck size={26} /></span>
        <h2 id="senha-forte-titulo">Crie uma senha mais forte</h2>
        <p>
          O app agora mostra dados do banco, então a senha de {user.nome} precisa ser mais segura.
          É rápido, e só precisa fazer uma vez.
        </p>

        <div className="senha-forte-campo">
          <input
            className="form-input" type={ver ? 'text' : 'password'} placeholder="Nova senha" autoFocus
            autoComplete="new-password" value={nova} onChange={e => setNova(e.target.value)}
          />
          <button type="button" onClick={() => setVer(v => !v)} aria-label={ver ? 'Esconder senha' : 'Mostrar senha'}>
            {ver ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        <input
          className="form-input" type={ver ? 'text' : 'password'} placeholder="Repita a nova senha"
          autoComplete="new-password" value={repete} onChange={e => setRepete(e.target.value)}
        />

        <ul className="senha-forte-regras">
          {regras.map(r => (
            <li key={r.texto} className={r.ok ? 'is-ok' : ''}>
              {r.ok ? <Check size={13} /> : <Circle size={13} />} {r.texto}
            </li>
          ))}
        </ul>

        {erro && <div className="senha-forte-erro" role="alert">{erro}</div>}

        <button className="btn btn-primary btn-lg w-full" type="submit" disabled={!pronto || salvando}>
          {salvando ? 'Salvando…' : 'Salvar nova senha'}
        </button>
        <button className="btn btn-ghost btn-sm" type="button" onClick={signOut}>Sair da conta</button>
      </form>
    </div>
  )
}
