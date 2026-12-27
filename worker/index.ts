// Worker da Cloudflare que serve o app.
//
// - Tudo que nao e /api/* sai direto dos arquivos estaticos (./out), sem
//   passar por este codigo.
// - /api/keepalive e o cron diario fazem uma leitura minima no Supabase,
//   para o plano gratuito nao pausar o projeto por inatividade. Some
//   quando o banco migrar para o D1.

async function pingBanco(env: Env): Promise<{ ok: boolean; status: number }> {
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/categorias?select=id&limit=1`, {
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` },
    })
    return { ok: res.ok, status: res.status }
  } catch {
    return { ok: false, status: 0 }
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url)

    if (pathname === '/api/keepalive') {
      const r = await pingBanco(env)
      return Response.json({ ...r, em: new Date().toISOString() }, { status: r.ok ? 200 : 503 })
    }

    if (pathname.startsWith('/api/')) {
      return Response.json({ erro: 'rota nao encontrada' }, { status: 404 })
    }

    return env.ASSETS.fetch(request)
  },

  async scheduled(_controller, env, ctx): Promise<void> {
    ctx.waitUntil(pingBanco(env))
  },
} satisfies ExportedHandler<Env>
