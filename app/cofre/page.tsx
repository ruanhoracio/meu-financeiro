'use client'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Copy, ExternalLink, Eye, EyeOff, KeyRound, Lock, Pencil, Plus, RefreshCw, Search, Star } from 'lucide-react'
import AppLayout from '@/components/layout/AppLayout'
import { Carregando, Janela, Rodape, Toast } from '@/components/organizacao/pecas'
import { LinkFora } from '@/components/organizacao/trabalho'
import { useOrganizacao, type Organizacao } from '@/components/organizacao/useOrganizacao'
import { useHideValues } from '@/contexts/HideValuesContext'
import { chaveConfere, cifrar, criarVerificador, decifrar, derivarChave, gerarSalt, gerarSenha, type Segredo } from '@/lib/cofre'
import { supabase } from '@/lib/supabase'
import { dominio, urlSegura } from '@/lib/trabalho'

const CATEGORIAS = ['Site', 'Software', 'Financeiro', 'Cliente', 'Rede social', 'Outro']
const MINUTOS_ABERTO = 5

type Item = { id: string; nome: string; categoria: string | null; favorito: boolean; cifra: string; atualizado_em: string }
type Cofre = { salt: string; verificador: string; itens: Item[] }
/** segredo null: cifrado com outra senha */
type Login = Item & { segredo: Segredo | null }
type Aberto = { chave: CryptoKey; cofre: Cofre; logins: Login[] }

async function lerCofre(chave: CryptoKey, cofre: Cofre): Promise<Aberto> {
  return { chave, cofre, logins: await Promise.all(cofre.itens.map(async i => ({ ...i, segredo: await decifrar<Segredo>(chave, i.cifra) }))) }
}

export default function CofrePage() {
  const { hidden, maskTexto } = useHideValues()
  const org = useOrganizacao([])
  const { avisar } = org
  // a chave vive so aqui: sair da tela ou recarregar tranca o cofre
  const [aberto, setAberto] = useState<Aberto | null>(null)
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [busca, setBusca] = useState('')
  const [visivel, setVisivel] = useState<string | null>(null)
  const [editando, setEditando] = useState<{ login: Login | null } | null>(null)
  const [trocando, setTrocando] = useState(false)

  const trancar = useCallback(() => {
    setAberto(null); setEditando(null); setTrocando(false); setVisivel(null); setBusca(''); setSenha('')
  }, [])

  const destrancado = aberto !== null
  useEffect(() => {
    if (!destrancado) return
    let ultimo = Date.now()
    const vencer = () => { if (Date.now() - ultimo > MINUTOS_ABERTO * 60_000) trancar() }
    // confere antes de renovar: o toque de quem volta depois do prazo nao reabre
    const usar = () => { vencer(); ultimo = Date.now() }
    const relogio = setInterval(vencer, 10_000)
    document.addEventListener('visibilitychange', vencer)
    for (const e of ['pointerdown', 'keydown']) document.addEventListener(e, usar, true)
    return () => {
      clearInterval(relogio)
      document.removeEventListener('visibilitychange', vencer)
      for (const e of ['pointerdown', 'keydown']) document.removeEventListener(e, usar, true)
    }
  }, [destrancado, trancar])

  if (!org.liberado) return null

  async function abrir(e: FormEvent) {
    e.preventDefault()
    if (!senha || ocupado) return
    setOcupado(true)
    setErro('')
    const { data, error } = await supabase.rpc('abrir_cofre', {})
    if (error) setErro('Não consegui abrir: ' + error.message)
    else {
      const chave = await derivarChave(senha, data.salt)
      if (await chaveConfere(chave, data.verificador)) { setAberto(await lerCofre(chave, data)); setSenha('') }
      else setErro('Senha incorreta.')
    }
    setOcupado(false)
  }

  /** Relê depois de gravar. Se a senha mudou em outro aparelho, tranca. */
  async function atualizar(chave: CryptoKey) {
    const { data, error } = await supabase.rpc('abrir_cofre', {})
    if (error) return avisar('Não consegui atualizar a lista.', 'error')
    if (!await chaveConfere(chave, data.verificador)) return trancar()
    const novo = await lerCofre(chave, data)
    setAberto(a => a && novo)
  }

  async function gravar(rota: string, dados: Record<string, unknown>, msg?: string): Promise<boolean> {
    if (!aberto) return false
    const { error } = await supabase.rpc(rota, dados)
    if (error) avisar('Não salvou: ' + error.message, 'error')
    else if (msg) avisar(msg)
    await atualizar(aberto.chave)
    return !error
  }

  async function copiar(texto: string, msg: string) {
    try { await navigator.clipboard.writeText(texto); avisar(msg) } catch { avisar('O navegador não deixou copiar.', 'error') }
  }

  if (!aberto) return (
    <AppLayout>
      <form className="nb-card cofre-porta" onSubmit={abrir}>
        <Lock size={36} strokeWidth={1.25} />
        <h1 className="page-title">Cofre</h1>
        <p>Digite a senha do cofre. Se você nunca trocou, é a mesma do meu-assessor.</p>
        <input type="password" className="form-input" value={senha} onChange={e => setSenha(e.target.value)} placeholder="Senha do cofre" aria-label="Senha do cofre" autoComplete="off" autoFocus />
        {erro && <p className="cofre-erro" role="alert">{erro}</p>}
        <button type="submit" className="btn btn-primary" disabled={!senha || ocupado}>{ocupado ? 'Abrindo...' : 'Abrir cofre'}</button>
      </form>
    </AppLayout>
  )

  const q = busca.trim().toLowerCase()
  const lista = aberto.logins
    .filter(l => !q || [l.nome, l.categoria, l.segredo?.usuario, l.segredo?.url].some(c => c?.toLowerCase().includes(q)))
    .sort((a, b) => Number(b.favorito) - Number(a.favorito) || a.nome.localeCompare(b.nome, 'pt-BR'))

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Cofre</h1>
          <p className="page-subtitle">{aberto.logins.length === 1 ? '1 login' : `${aberto.logins.length} logins`}. Tranca sozinho depois de {MINUTOS_ABERTO} minutos parado.</p>
        </div>
        <div className="org-acoes">
          <button className="btn btn-secondary" onClick={trancar}><Lock size={16} /> Trancar</button>
          <button className="btn btn-primary" onClick={() => setEditando({ login: null })}><Plus size={16} /> Novo login</button>
        </div>
      </div>

      <div className="org-filtros">
        <label className="org-busca"><Search size={16} /><input className="form-input" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar login" aria-label="Buscar login" /></label>
        <button className="btn btn-ghost btn-sm" onClick={() => setTrocando(true)}><KeyRound size={15} /> Trocar senha do cofre</button>
      </div>

      {org.carregando ? <Carregando /> : lista.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><KeyRound size={44} strokeWidth={1.25} /></div>
          <div className="empty-state-title">{q ? 'Nada encontrado' : 'Cofre vazio'}</div>
          <div className="empty-state-text">{q ? 'Tente outra busca.' : 'Guarde aqui o primeiro login.'}</div>
        </div>
      ) : (
        <div className="cofre-grade">
          {lista.map(l => {
            const s = l.segredo
            const url = urlSegura(s?.url ?? null)
            const mostra = visivel === l.id && !hidden
            return (
              <section key={l.id} className="nb-card cofre-login">
                <div className="cofre-topo">
                  <div><h3>{maskTexto(l.nome)}</h3>{l.categoria && <small>{l.categoria}</small>}</div>
                  <button type="button" className={`btn btn-ghost btn-icon ${l.favorito ? 'is-favorito' : ''}`} aria-pressed={l.favorito} aria-label="Favorito" onClick={() => gravar('favoritar_cofre', { id: l.id, favorito: !l.favorito })}><Star size={16} fill={l.favorito ? 'currentColor' : 'none'} /></button>
                  <button type="button" className="btn btn-ghost btn-icon" aria-label="Editar login" onClick={() => setEditando({ login: l })}><Pencil size={15} /></button>
                </div>
                {!s ? <p className="cofre-erro">Este login não abre com a senha atual.</p> : (
                  <>
                    {s.usuario && (
                      <div className="cofre-campo">
                        <small>Usuário</small><span>{maskTexto(s.usuario)}</span>
                        <button type="button" className="btn btn-ghost btn-icon" aria-label="Copiar usuário" onClick={() => copiar(s.usuario!, 'Usuário copiado.')}><Copy size={15} /></button>
                      </div>
                    )}
                    {s.senha && (
                      <div className="cofre-campo">
                        <small>Senha</small><span className="cofre-senha">{mostra ? s.senha : '••••••••••'}</span>
                        <button type="button" className="btn btn-ghost btn-icon" disabled={hidden} aria-label={mostra ? 'Esconder senha' : 'Mostrar senha'} onClick={() => setVisivel(mostra ? null : l.id)}>{mostra ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                        <button type="button" className="btn btn-ghost btn-icon" aria-label="Copiar senha" onClick={() => copiar(s.senha!, 'Senha copiada.')}><Copy size={15} /></button>
                      </div>
                    )}
                    {s.notas && <p className="cofre-notas">{maskTexto(s.notas)}</p>}
                    {url && <LinkFora url={url} className="org-ver">{maskTexto(dominio(url))} <ExternalLink size={13} /></LinkFora>}
                  </>
                )}
              </section>
            )
          })}
        </div>
      )}

      {editando && <ModalLogin login={editando.login} aberto={aberto} avisar={avisar} gravar={gravar} aoFechar={() => setEditando(null)} />}
      {trocando && <ModalSenha aberto={aberto} avisar={avisar} aoTrocar={trancar} aoFechar={() => setTrocando(false)} />}
      <Toast toast={org.toast} />
    </AppLayout>
  )
}

function ModalLogin({ login, aberto, avisar, gravar, aoFechar }: {
  login: Login | null; aberto: Aberto; avisar: Organizacao['avisar']; aoFechar: () => void
  gravar: (rota: string, dados: Record<string, unknown>, msg?: string) => Promise<boolean>
}) {
  const { hidden, maskTexto } = useHideValues()
  const s = login?.segredo
  const inicial = { nome: login?.nome ?? '', categoria: login?.categoria ?? 'Site', url: s?.url ?? '', usuario: s?.usuario ?? '', senha: s?.senha ?? '', notas: s?.notas ?? '' }
  const [f, setF] = useState(inicial)
  const [mostra, setMostra] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const mudar = (parte: Partial<typeof f>) => setF(a => ({ ...a, ...parte }))
  // salvar por cima de um login que nao abriu apagaria o que esta dentro dele
  const ilegivel = !!login && !s

  const fechar = () => {
    if (JSON.stringify(f) !== JSON.stringify(inicial) && !confirm('Fechar sem salvar?')) return
    aoFechar()
  }

  async function salvar() {
    if (!f.nome.trim() || ilegivel || salvando) return
    if (f.url.trim() && !urlSegura(f.url)) return avisar('O site não parece um endereço.', 'error')
    setSalvando(true)
    const segredo: Segredo = { url: f.url.trim() || undefined, usuario: f.usuario.trim() || undefined, senha: f.senha || undefined, notas: f.notas.trim() || undefined }
    const certo = await gravar('salvar_cofre', {
      ...(login ? { id: login.id } : {}), nome: f.nome.trim(), categoria: f.categoria, salt: aberto.cofre.salt, cifra: await cifrar(aberto.chave, segredo),
    }, login ? 'Login atualizado.' : 'Login guardado.')
    setSalvando(false)
    if (certo) aoFechar()
  }

  async function excluir() {
    if (!login || !confirm(`Excluir “${maskTexto(login.nome)}” do cofre? Não dá para desfazer.`)) return
    if (await gravar('excluir_cofre', { id: login.id }, 'Login excluído.')) aoFechar()
  }

  return (
    <Janela titulo={login ? 'Editar login' : 'Novo login'} aoFechar={fechar} aoEnviar={salvar}
      rodape={<Rodape aoExcluir={login ? excluir : undefined} aoFechar={fechar} salvando={salvando} podeSalvar={!!f.nome.trim() && !ilegivel} />}>
      {ilegivel ? <p className="cofre-erro">Este login não abre com a senha atual, então não dá para editar.</p> : (
        <>
          <div className="form-grid form-grid-2 org-par">
            <label className="form-group"><span className="form-label">Nome</span><input className="form-input" value={f.nome} onChange={e => mudar({ nome: e.target.value })} placeholder="Ex.: Google Drive" autoFocus={!login} /></label>
            <label className="form-group"><span className="form-label">Categoria</span><select className="form-select" value={f.categoria} onChange={e => mudar({ categoria: e.target.value })}>{[...new Set([...CATEGORIAS, f.categoria])].map(c => <option key={c}>{c}</option>)}</select></label>
          </div>
          <label className="form-group"><span className="form-label">Site</span><input className="form-input" inputMode="url" autoCapitalize="none" value={f.url} onChange={e => mudar({ url: e.target.value })} placeholder="Opcional" /></label>
          <label className="form-group"><span className="form-label">Usuário ou e-mail</span><input className="form-input" autoCapitalize="none" autoComplete="off" value={f.usuario} onChange={e => mudar({ usuario: e.target.value })} /></label>
          <div className="form-group">
            <span className="form-label">Senha</span>
            <div className="org-sub-nova">
              <input type={mostra && !hidden ? 'text' : 'password'} className="form-input" autoCapitalize="none" autoComplete="new-password" value={f.senha} onChange={e => mudar({ senha: e.target.value })} aria-label="Senha" />
              <button type="button" className="btn btn-secondary btn-icon" disabled={hidden} aria-label={mostra ? 'Esconder senha' : 'Mostrar senha'} onClick={() => setMostra(!mostra)}>{mostra ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              <button type="button" className="btn btn-secondary" onClick={() => { if (!f.senha || confirm('Trocar a senha escrita por uma nova?')) { mudar({ senha: gerarSenha() }); setMostra(true) } }}><RefreshCw size={15} /> Gerar</button>
            </div>
          </div>
          <label className="form-group"><span className="form-label">Notas</span><textarea className="form-textarea" rows={3} value={f.notas} onChange={e => mudar({ notas: e.target.value })} placeholder="Opcional" /></label>
        </>
      )}
    </Janela>
  )
}

function ModalSenha({ aberto, avisar, aoTrocar, aoFechar }: { aberto: Aberto; avisar: Organizacao['avisar']; aoTrocar: () => void; aoFechar: () => void }) {
  const [f, setF] = useState({ atual: '', nova: '', repete: '' })
  const [salvando, setSalvando] = useState(false)
  const mudar = (parte: Partial<typeof f>) => setF(a => ({ ...a, ...parte }))

  async function salvar() {
    if (salvando) return
    if (f.nova.length < 10) return avisar('Use pelo menos 10 caracteres na senha nova.', 'error')
    if (f.nova !== f.repete) return avisar('A senha nova e a repetição estão diferentes.', 'error')
    if (aberto.logins.some(l => !l.segredo)) return avisar('Há um login que não abre com a senha atual. Exclua ou recupere antes de trocar.', 'error')
    setSalvando(true)
    const { cofre, logins } = aberto
    if (!await chaveConfere(await derivarChave(f.atual, cofre.salt), cofre.verificador)) {
      setSalvando(false)
      return avisar('A senha atual está errada.', 'error')
    }
    const salt = gerarSalt()
    const chave = await derivarChave(f.nova, salt)
    const { error } = await supabase.rpc('trocar_senha_cofre', {
      salt_atual: cofre.salt, salt, verificador: await criarVerificador(chave),
      itens: await Promise.all(logins.map(async l => ({ id: l.id, atualizado_em: l.atualizado_em, cifra: await cifrar(chave, l.segredo) }))),
    })
    setSalvando(false)
    if (error) return avisar('Não trocou: ' + error.message, 'error')
    alert('Senha do cofre trocada. Abra de novo com a senha nova.')
    aoTrocar()
  }

  const campo = (rotulo: string, nome: keyof typeof f, foco = false) => (
    <label className="form-group"><span className="form-label">{rotulo}</span><input type="password" className="form-input" autoComplete="off" value={f[nome]} onChange={e => mudar({ [nome]: e.target.value })} autoFocus={foco} /></label>
  )
  return (
    <Janela titulo="Trocar senha do cofre" aoFechar={aoFechar} aoEnviar={salvar} rodape={<Rodape aoFechar={aoFechar} salvando={salvando} podeSalvar={!!f.atual && !!f.nova && !!f.repete} />}>
      <p className="org-nota">Guarde bem a senha nova. Se esquecer, ninguém consegue abrir o cofre.</p>
      {campo('Senha atual', 'atual', true)}
      {campo('Senha nova', 'nova')}
      {campo('Repita a senha nova', 'repete')}
    </Janela>
  )
}
