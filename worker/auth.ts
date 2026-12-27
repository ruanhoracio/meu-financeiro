// Login dos dois perfis (eu / esposa).
//
// A senha e guardada como hash PBKDF2 em `credenciais` e conferida aqui,
// no servidor. Quem acerta recebe um token assinado (HMAC) que o app
// manda em toda chamada.
//
// Camadas de protecao:
// - Senha forte obrigatoria (8+ caracteres, com letras e numeros). Quem
//   ainda tem senha fraca consegue entrar, mas o token sai marcado e o app
//   obriga a troca; os dados do banco ficam fechados ate la.
// - Senha errada 5 vezes bloqueia o perfil; cada bloqueio dura mais.
// - A sessao vale 30 dias. Os dados do banco exigem que a senha tenha sido
//   digitada nas ultimas 24 h (ver exigirSenhaRecente).
//
// Primeiro acesso: enquanto um perfil nao tem senha, a primeira senha
// digitada para ele passa a ser a senha.

import { ErroApi, agoraIso } from './esquema'

export type Dono = 'eu' | 'esposa'

const PADRAO: Record<Dono, { id: string; nome: string; email: string }> = {
  eu:     { id: '00000000-0000-0000-0000-000000000001', nome: 'Ruan',  email: 'eu@meufinanceiro.com' },
  esposa: { id: '00000000-0000-0000-0000-000000000002', nome: 'Karol', email: 'esposa@meufinanceiro.com' },
}

const ITERACOES = 100_000
const VALIDADE_DIAS = 30
const MAX_FALHAS = 5
const BLOQUEIOS_MIN = [5, 15, 60]
const SENHA_RECENTE_H = 24
export const SENHA_MIN = 8

export const senhaForte = (s: string) => s.length >= SENHA_MIN && /[a-zA-Z]/.test(s) && /\d/.test(s)

export type Sessao = { dono: Dono; forte: boolean; provadaEm: number }

const enc = new TextEncoder()

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let s = ''
  for (const b of u8) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function deB64url(texto: string): Uint8Array {
  const s = atob(texto.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, c => c.charCodeAt(0))
}

async function hashSenha(senha: string, sal: Uint8Array): Promise<string> {
  const chave = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: ITERACOES }, chave, 256)
  return b64url(bits)
}

function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let dif = 0
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return dif === 0
}

async function chaveHmac(segredo: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

function segredoDe(env: Env): string {
  if (!env.SESSAO_SEGREDO) throw new ErroApi(500, 'CONFIG', 'SESSAO_SEGREDO nao configurado')
  return env.SESSAO_SEGREDO
}

/** `iat` e o momento em que a senha foi digitada; `f` diz se ela e forte. */
async function emitirToken(env: Env, dono: Dono, forte: boolean): Promise<string> {
  const agora = Date.now()
  const corpo = b64url(enc.encode(JSON.stringify({ dono, iat: agora, f: forte, exp: agora + VALIDADE_DIAS * 86_400_000 })))
  const assinatura = await crypto.subtle.sign('HMAC', await chaveHmac(segredoDe(env)), enc.encode(corpo))
  return `v1.${corpo}.${b64url(assinatura)}`
}

/** Devolve a sessao do token, ou lanca 401. */
export async function autenticar(request: Request, env: Env): Promise<Sessao> {
  const negar = () => new ErroApi(401, 'SESSAO', 'sessao invalida ou expirada')
  const cabecalho = request.headers.get('Authorization') ?? ''
  const [versao, corpo, assinatura] = cabecalho.replace(/^Bearer\s+/i, '').split('.')
  if (versao !== 'v1' || !corpo || !assinatura) throw negar()

  let valido = false
  try {
    valido = await crypto.subtle.verify('HMAC', await chaveHmac(segredoDe(env)), deB64url(assinatura), enc.encode(corpo))
  } catch (e) {
    if (e instanceof ErroApi) throw e
  }
  if (!valido) throw negar()

  const dados = JSON.parse(new TextDecoder().decode(deB64url(corpo))) as { dono: Dono; exp: number; iat?: number; f?: boolean }
  if ((dados.dono !== 'eu' && dados.dono !== 'esposa') || Date.now() > dados.exp) throw negar()
  // tokens antigos (sem iat, validade de 1 ano) deixam de valer: e so entrar de novo
  if (typeof dados.iat !== 'number') throw negar()
  // sessao aberta antes da ultima troca de senha deixa de valer
  const cred = await env.DB.prepare('SELECT atualizado_em FROM credenciais WHERE dono = ?')
    .bind(dados.dono).first<{ atualizado_em: string }>()
  if (!cred || dados.iat < Date.parse(cred.atualizado_em)) throw negar()
  return { dono: dados.dono, forte: dados.f === true, provadaEm: dados.iat }
}

/** Para dados sensiveis: senha forte, e digitada ha pouco. */
export function exigirSenhaRecente(sessao: Sessao): void {
  if (!sessao.forte) {
    throw new ErroApi(403, 'SENHA_FRACA', 'Crie uma senha forte para ver os dados do banco.')
  }
  if (Date.now() - sessao.provadaEm > SENHA_RECENTE_H * 3_600_000) {
    throw new ErroApi(401, 'REAUTH', 'Confirme sua senha para abrir os dados do banco.')
  }
}

function validarDono(dono: unknown): Dono {
  if (dono !== 'eu' && dono !== 'esposa') throw new ErroApi(400, 'AUTH', 'perfil invalido')
  return dono
}

function validarSenha(senha: unknown): string {
  if (typeof senha !== 'string' || !senhaForte(senha)) {
    throw new ErroApi(400, 'SENHA_FRACA', `A senha precisa ter pelo menos ${SENHA_MIN} caracteres, com letras e números.`)
  }
  if (senha.length > 200) throw new ErroApi(400, 'AUTH', 'senha longa demais')
  return senha
}

async function gravarSenha(env: Env, dono: Dono, senha: string): Promise<void> {
  const sal = crypto.getRandomValues(new Uint8Array(16))
  await env.DB.prepare(
    `INSERT INTO credenciais (dono, sal, hash, falhas, bloqueios, bloqueado_ate, atualizado_em) VALUES (?, ?, ?, 0, 0, NULL, ?)
     ON CONFLICT (dono) DO UPDATE SET sal = excluded.sal, hash = excluded.hash, falhas = 0, bloqueios = 0,
       bloqueado_ate = NULL, atualizado_em = excluded.atualizado_em`,
  ).bind(dono, b64url(sal), await hashSenha(senha, sal), agoraIso()).run()
}

/** Quais perfis ja tem senha definida (a tela de login usa para o primeiro acesso). */
export async function estado(env: Env): Promise<Record<Dono, boolean>> {
  const { results } = await env.DB.prepare('SELECT dono FROM credenciais').all<{ dono: Dono }>()
  const tem = new Set(results.map(r => r.dono))
  return { eu: tem.has('eu'), esposa: tem.has('esposa') }
}

export async function entrar(env: Env, corpo: { dono?: unknown; senha?: unknown }) {
  const dono = validarDono(corpo.dono)
  const cred = await env.DB.prepare('SELECT sal, hash, falhas, bloqueios, bloqueado_ate FROM credenciais WHERE dono = ?')
    .bind(dono).first<{ sal: string; hash: string; falhas: number; bloqueios: number; bloqueado_ate: string | null }>()

  let criou = false
  let forte = true
  if (!cred) {
    await gravarSenha(env, dono, validarSenha(corpo.senha))
    criou = true
  } else {
    if (cred.bloqueado_ate && new Date(cred.bloqueado_ate) > new Date()) {
      const faltam = Math.ceil((Date.parse(cred.bloqueado_ate) - Date.now()) / 60_000)
      throw new ErroApi(429, 'BLOQUEADO', `Muitas tentativas. Aguarde ${faltam} min e tente de novo.`)
    }
    const senha = typeof corpo.senha === 'string' ? corpo.senha : ''
    if (!iguais(await hashSenha(senha, deB64url(cred.sal)), cred.hash)) {
      const falhas = cred.falhas + 1
      if (falhas >= MAX_FALHAS) {
        // cada bloqueio dura mais que o anterior
        const minutos = BLOQUEIOS_MIN[Math.min(cred.bloqueios, BLOQUEIOS_MIN.length - 1)]
        await env.DB.prepare('UPDATE credenciais SET falhas = 0, bloqueios = bloqueios + 1, bloqueado_ate = ? WHERE dono = ?')
          .bind(new Date(Date.now() + minutos * 60_000).toISOString(), dono).run()
        throw new ErroApi(429, 'BLOQUEADO', `Senha incorreta ${MAX_FALHAS} vezes. Perfil bloqueado por ${minutos} min.`)
      }
      await env.DB.prepare('UPDATE credenciais SET falhas = ? WHERE dono = ?').bind(falhas, dono).run()
      throw new ErroApi(401, 'SENHA', `Senha incorreta. Restam ${MAX_FALHAS - falhas} tentativa${MAX_FALHAS - falhas === 1 ? '' : 's'}.`)
    }
    if (cred.falhas > 0 || cred.bloqueios > 0 || cred.bloqueado_ate) {
      await env.DB.prepare('UPDATE credenciais SET falhas = 0, bloqueios = 0, bloqueado_ate = NULL WHERE dono = ?').bind(dono).run()
    }
    // senha certa, mas criada antes da regra atual: entra e e obrigado a trocar
    forte = senhaForte(senha)
  }

  let perfil = await env.DB.prepare('SELECT id, nome FROM perfis WHERE dono = ?')
    .bind(dono).first<{ id: string; nome: string }>()
  if (!perfil) {
    perfil = { id: PADRAO[dono].id, nome: PADRAO[dono].nome }
    await env.DB.prepare('INSERT INTO perfis (id, dono, nome, updated_at) VALUES (?, ?, ?, ?)')
      .bind(perfil.id, dono, perfil.nome, agoraIso()).run()
  }

  return {
    token: await emitirToken(env, dono, forte),
    criou,
    senhaFraca: !forte,
    usuario: { id: perfil.id, dono, nome: perfil.nome, email: PADRAO[dono].email },
  }
}

/** Troca a senha e devolve um token novo, ja marcado como senha forte. */
export async function trocarSenha(env: Env, dono: Dono, corpo: { nova?: unknown }) {
  await gravarSenha(env, dono, validarSenha(corpo.nova))
  return { ok: true, token: await emitirToken(env, dono, true) }
}
