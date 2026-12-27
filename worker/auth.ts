// Login dos dois perfis (eu / esposa).
//
// A senha e guardada como hash PBKDF2 em `credenciais` e conferida aqui,
// no servidor. Quem acerta recebe um token assinado (HMAC) que o app
// manda em toda chamada. No Supabase a senha era comparada no proprio
// navegador e a API do banco aceitava qualquer um com a chave publica.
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
const VALIDADE_DIAS = 365
const MAX_FALHAS = 5
const BLOQUEIO_MIN = 5
export const SENHA_MIN = 4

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

async function emitirToken(env: Env, dono: Dono): Promise<string> {
  const corpo = b64url(enc.encode(JSON.stringify({ dono, exp: Date.now() + VALIDADE_DIAS * 86_400_000 })))
  const assinatura = await crypto.subtle.sign('HMAC', await chaveHmac(segredoDe(env)), enc.encode(corpo))
  return `v1.${corpo}.${b64url(assinatura)}`
}

/** Devolve o dono do token, ou lanca 401. */
export async function autenticar(request: Request, env: Env): Promise<Dono> {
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

  const dados = JSON.parse(new TextDecoder().decode(deB64url(corpo))) as { dono: Dono; exp: number }
  if ((dados.dono !== 'eu' && dados.dono !== 'esposa') || Date.now() > dados.exp) throw negar()
  return dados.dono
}

function validarDono(dono: unknown): Dono {
  if (dono !== 'eu' && dono !== 'esposa') throw new ErroApi(400, 'AUTH', 'perfil invalido')
  return dono
}

function validarSenha(senha: unknown): string {
  if (typeof senha !== 'string' || senha.length < SENHA_MIN) {
    throw new ErroApi(400, 'SENHA_CURTA', `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`)
  }
  if (senha.length > 200) throw new ErroApi(400, 'AUTH', 'senha longa demais')
  return senha
}

async function gravarSenha(env: Env, dono: Dono, senha: string): Promise<void> {
  const sal = crypto.getRandomValues(new Uint8Array(16))
  await env.DB.prepare(
    `INSERT INTO credenciais (dono, sal, hash, falhas, bloqueado_ate, atualizado_em) VALUES (?, ?, ?, 0, NULL, ?)
     ON CONFLICT (dono) DO UPDATE SET sal = excluded.sal, hash = excluded.hash, falhas = 0,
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
  const cred = await env.DB.prepare('SELECT sal, hash, falhas, bloqueado_ate FROM credenciais WHERE dono = ?')
    .bind(dono).first<{ sal: string; hash: string; falhas: number; bloqueado_ate: string | null }>()

  let criou = false
  if (!cred) {
    await gravarSenha(env, dono, validarSenha(corpo.senha))
    criou = true
  } else {
    if (cred.bloqueado_ate && new Date(cred.bloqueado_ate) > new Date()) {
      throw new ErroApi(429, 'BLOQUEADO', `Muitas tentativas. Aguarde ${BLOQUEIO_MIN} minutos e tente de novo.`)
    }
    const senha = typeof corpo.senha === 'string' ? corpo.senha : ''
    if (!iguais(await hashSenha(senha, deB64url(cred.sal)), cred.hash)) {
      const falhas = cred.falhas + 1
      const bloquear = falhas >= MAX_FALHAS
      await env.DB.prepare('UPDATE credenciais SET falhas = ?, bloqueado_ate = ? WHERE dono = ?')
        .bind(bloquear ? 0 : falhas, bloquear ? new Date(Date.now() + BLOQUEIO_MIN * 60_000).toISOString() : null, dono)
        .run()
      throw new ErroApi(401, 'SENHA', 'Senha incorreta. Tente novamente.')
    }
    if (cred.falhas > 0 || cred.bloqueado_ate) {
      await env.DB.prepare('UPDATE credenciais SET falhas = 0, bloqueado_ate = NULL WHERE dono = ?').bind(dono).run()
    }
  }

  let perfil = await env.DB.prepare('SELECT id, nome FROM perfis WHERE dono = ?')
    .bind(dono).first<{ id: string; nome: string }>()
  if (!perfil) {
    perfil = { id: PADRAO[dono].id, nome: PADRAO[dono].nome }
    await env.DB.prepare('INSERT INTO perfis (id, dono, nome, updated_at) VALUES (?, ?, ?, ?)')
      .bind(perfil.id, dono, perfil.nome, agoraIso()).run()
  }

  return {
    token: await emitirToken(env, dono),
    criou,
    usuario: { id: perfil.id, dono, nome: perfil.nome, email: PADRAO[dono].email },
  }
}

export async function trocarSenha(env: Env, dono: Dono, corpo: { nova?: unknown }) {
  await gravarSenha(env, dono, validarSenha(corpo.nova))
  return { ok: true }
}
