// Worker da Cloudflare que serve o meu financeiro.
//
// - Tudo que nao e /api/* sai direto dos arquivos estaticos (./out), sem
//   passar por este codigo.
// - /api/* e a API do app sobre o banco D1. Fora o login e a leitura da
//   foto de perfil, toda rota exige o token emitido em /api/auth/entrar.

import { ErroApi, agoraIso } from './esquema'
import { executar, salvarCofrinho, type Pedido } from './consulta'
import { autenticar, entrar, estado, exigirSenhaRecente, trocarSenha } from './auth'
import { apiBanco, tick } from './pluggy'
import { apiTrabalho } from './trabalho'

const AVATAR_MAX = 1024 * 1024

function json(corpo: unknown, status = 200): Response {
  return Response.json(corpo, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' },
  })
}

async function lerJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T
  } catch {
    throw new ErroApi(400, 'PGRST102', 'corpo do pedido invalido')
  }
}

// O Supabase fica como copia de seguranca depois da migracao. O plano
// gratuito pausa projetos parados, entao o cron diario faz uma leitura
// minima la para mante-lo acessivel.
async function pingSupabase(env: Env): Promise<{ ok: boolean; status: number }> {
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/categorias?select=id&limit=1`, {
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` },
    })
    return { ok: res.ok, status: res.status }
  } catch {
    return { ok: false, status: 0 }
  }
}

async function api(request: Request, env: Env, rota: string): Promise<Response> {
  const metodo = request.method

  // ---- rotas abertas ----
  if (rota === '/api/saude' && metodo === 'GET') {
    await env.DB.prepare('SELECT 1').first()
    return json({ ok: true, em: agoraIso() })
  }
  if (rota === '/api/keepalive' && metodo === 'GET') {
    const r = await pingSupabase(env)
    return json({ ...r, em: agoraIso() }, r.ok ? 200 : 503)
  }
  if (rota === '/api/auth/estado' && metodo === 'GET') return json(await estado(env))
  if (rota === '/api/auth/entrar' && metodo === 'POST') return json(await entrar(env, await lerJson(request)))

  const fotoDe = rota.match(/^\/api\/avatar\/(eu|esposa)$/)
  if (fotoDe && metodo === 'GET') {
    const foto = await env.DB.prepare('SELECT tipo, dados FROM avatares WHERE dono = ?')
      .bind(fotoDe[1]).first<{ tipo: string; dados: ArrayBuffer }>()
    if (!foto) return new Response('sem foto', { status: 404 })
    // a URL muda (?v=) a cada troca de foto, entao pode ficar em cache
    return new Response(new Uint8Array(foto.dados), {
      headers: { 'Content-Type': foto.tipo, 'Cache-Control': 'public, max-age=31536000, immutable' },
    })
  }

  // ---- daqui para baixo, so com sessao valida ----
  const sessao = await autenticar(request, env)
  const dono = sessao.dono

  if (rota === '/api/db' && metodo === 'POST') {
    return json({ data: await executar(env.DB, await lerJson<Pedido>(request), dono), error: null })
  }
  if (rota === '/api/rpc/salvar_cofrinho' && metodo === 'POST') {
    return json({ data: await salvarCofrinho(env.DB, await lerJson(request), dono), error: null })
  }
  if (rota.startsWith('/api/rpc/') && metodo === 'POST') {
    return json({ data: await apiTrabalho(env, rota.slice('/api/rpc/'.length), await lerJson(request), dono), error: null })
  }
  if (rota === '/api/auth/senha' && metodo === 'POST') {
    return json(await trocarSenha(env, dono, await lerJson(request)))
  }
  if (rota === '/api/avatar' && metodo === 'POST') {
    const tipo = request.headers.get('Content-Type') ?? ''
    if (!tipo.startsWith('image/')) throw new ErroApi(400, 'AVATAR', 'envie uma imagem')
    const dados = await request.arrayBuffer()
    if (dados.byteLength === 0 || dados.byteLength > AVATAR_MAX) throw new ErroApi(400, 'AVATAR', 'imagem vazia ou grande demais')
    await env.DB.prepare(
      `INSERT INTO avatares (dono, tipo, dados, atualizado_em) VALUES (?, ?, ?, ?)
       ON CONFLICT (dono) DO UPDATE SET tipo = excluded.tipo, dados = excluded.dados, atualizado_em = excluded.atualizado_em`,
    ).bind(dono, tipo, dados, agoraIso()).run()
    return json({ data: { path: dono }, error: null })
  }

  if (rota === '/api/banco' || rota.startsWith('/api/banco/')) {
    // dados bancarios: so com senha forte digitada nas ultimas 24 h
    exigirSenhaRecente(sessao)
    return json({ data: await apiBanco(request, env, rota, dono), error: null })
  }

  throw new ErroApi(404, 'ROTA', 'rota nao encontrada')
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request)

    try {
      return await api(request, env, pathname)
    } catch (e) {
      // Mesmo formato de erro que o app recebia do Supabase.
      const erro = e instanceof ErroApi ? e : new ErroApi(500, 'INTERNO', e instanceof Error ? e.message : String(e))
      if (erro.status >= 500) console.error(pathname, erro.message)
      return json({ data: null, error: { message: erro.message, code: erro.code } }, erro.status)
    }
  },

  // Um unico cron, a cada 10 min: confere a Pluggy e, uma vez por dia
  // (09:00 UTC), faz a leitura que mantem o Supabase de reserva acordado.
  async scheduled(controller, env, ctx): Promise<void> {
    ctx.waitUntil(tick(env))
    const quando = new Date(controller.scheduledTime)
    if (quando.getUTCHours() === 9 && quando.getUTCMinutes() < 10) ctx.waitUntil(pingSupabase(env))
  },
} satisfies ExportedHandler<Env>
