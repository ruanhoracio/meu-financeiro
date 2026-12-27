// Regras do trabalho do Ruan que nao cabem numa consulta simples:
// - video e entrega do mes andam juntos, gravados na mesma transacao;
// - agenda do Zernio, so leitura;
// - titulo e descricao de um link, lidos do proprio site.

import { ErroApi, agoraIso, codificar, decodificar } from './esquema'
import { traduzirErro } from './consulta'
import type { Dono } from './auth'

type Linha = Record<string, unknown>

const CAMPOS_VIDEO = [
  'titulo', 'projeto_id', 'formato', 'estagio', 'prazo', 'estimativa_horas', 'horas_reais',
  'aguardando', 'link_bruto', 'link_entrega', 'instrucoes', 'rodadas_alteracao',
]
const CAMPOS_ENTREGA = ['titulo', 'formato', 'projeto_id', 'concluido', 'mes', 'ano']

/** Instante no relogio de Brasilia (UTC-3 o ano todo): 'YYYY-MM-DDTHH:MM'. */
const emBrasilia = (d: Date) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 16)

function escolher(a: Linha, campos: string[]): string[] {
  const vieram = campos.filter(c => a[c] !== undefined)
  if (vieram.includes('titulo') && !String(a.titulo ?? '').trim()) throw new ErroApi(400, 'TITULO', 'escreva um título')
  return vieram
}

function inserir(db: D1Database, tabela: string, linha: Linha): D1PreparedStatement {
  const cols = Object.keys(linha)
  return db.prepare(`INSERT INTO ${tabela} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
    .bind(...cols.map(c => codificar(tabela, c, linha[c])))
}

function atualizar(db: D1Database, tabela: string, linha: Linha, onde: string, ...params: unknown[]): D1PreparedStatement {
  const cols = Object.keys(linha)
  return db.prepare(`UPDATE ${tabela} SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE ${onde}`)
    .bind(...cols.map(c => codificar(tabela, c, linha[c])), ...params)
}

const pegar = (a: Linha, cols: string[]) => Object.fromEntries(cols.map(c => [c, a[c]]))

/**
 * Cria ou edita um video. Chegou em Enviado: entra nas entregas do mes, ja
 * feita. Saiu de Enviado: a entrega dele sai. Editar um video que ja estava
 * enviado so atualiza a entrega que existir, nunca cria outra.
 */
async function salvarVideo(db: D1Database, a: Linha): Promise<Linha> {
  const agora = agoraIso()
  const mudanca = pegar(a, escolher(a, CAMPOS_VIDEO))
  const atual = a.id ? await db.prepare('SELECT * FROM videos WHERE id = ?').bind(a.id).first<Linha>() : null
  if (a.id && !atual) throw new ErroApi(404, 'VIDEO', 'este vídeo não existe mais')
  if (!atual && !mudanca.titulo) throw new ErroApi(400, 'TITULO', 'escreva um título')

  const id = (a.id as string) ?? crypto.randomUUID()
  const antes = atual?.estagio ?? null
  const depois = mudanca.estagio ?? antes ?? 'briefing'
  if (antes !== depois) {
    mudanca.movido_em = agora
    mudanca.entregue_em = depois === 'entregue' ? agora : null
  }
  const video: Linha = { formato: 'outro', projeto_id: null, ...(atual ?? {}), ...mudanca }
  const espelho = pegar(video, ['titulo', 'formato', 'projeto_id'])

  const comandos: D1PreparedStatement[] = []
  if (!atual) comandos.push(inserir(db, 'videos', { id, ...mudanca, estagio: depois, criado_em: agora }))
  else if (Object.keys(mudanca).length) comandos.push(atualizar(db, 'videos', mudanca, 'id = ?', id))

  if (depois === 'entregue') {
    if (antes === 'entregue') comandos.push(atualizar(db, 'entregas_mensais', espelho, 'video_id = ?', id))
    else {
      const [ano, mes] = emBrasilia(new Date()).split('-').map(Number)
      comandos.push(inserir(db, 'entregas_mensais', { id: crypto.randomUUID(), ...espelho, concluido: true, mes, ano, video_id: id, criado_em: agora }))
    }
  } else if (antes === 'entregue') {
    comandos.push(db.prepare('DELETE FROM entregas_mensais WHERE video_id = ?').bind(id))
  }
  if (comandos.length) await db.batch(comandos)
  return decodificar('videos', (await db.prepare('SELECT * FROM videos WHERE id = ?').bind(id).first<Linha>())!)
}

/** Cria ou edita uma entrega. Se ela veio do Pipeline, o video muda junto. */
async function salvarEntrega(db: D1Database, a: Linha): Promise<null> {
  const mudanca = pegar(a, escolher(a, CAMPOS_ENTREGA))
  if (!a.id) {
    if (!mudanca.titulo) throw new ErroApi(400, 'TITULO', 'escreva um título')
    await inserir(db, 'entregas_mensais', { id: crypto.randomUUID(), ...mudanca, criado_em: agoraIso() }).run()
    return null
  }
  const espelho = pegar(mudanca, ['titulo', 'formato', 'projeto_id'].filter(c => c in mudanca))
  const comandos: D1PreparedStatement[] = []
  if (Object.keys(mudanca).length) comandos.push(atualizar(db, 'entregas_mensais', mudanca, 'id = ?', a.id))
  if (Object.keys(espelho).length) {
    comandos.push(atualizar(db, 'videos', espelho, 'id = (SELECT video_id FROM entregas_mensais WHERE id = ?)', a.id))
  }
  if (comandos.length) await db.batch(comandos)
  return null
}

// ---- links ----

const LIMITE_HTML = 200_000

const semEntidades = (s: string) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')

/** So o comeco da pagina: e onde ficam o titulo e a descricao. */
async function comecoDe(res: Response): Promise<string> {
  const leitor = res.body?.getReader()
  if (!leitor) return ''
  const texto = new TextDecoder()
  let html = ''
  while (html.length < LIMITE_HTML) {
    const { done, value } = await leitor.read()
    if (done) break
    html += texto.decode(value, { stream: true })
  }
  await leitor.cancel().catch(() => {})
  return html.slice(0, LIMITE_HTML)
}

/** Se o site bloquear ou demorar, volta vazio e o titulo e escrito a mao. */
async function infoLink(a: Linha): Promise<{ titulo: string; descricao: string }> {
  const vazio = { titulo: '', descricao: '' }
  let url: URL
  try { url = new URL(String(a.url)) } catch { return vazio }
  if (!/^https?:$/.test(url.protocol)) return vazio
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (compatible; leitor-de-titulo)' } })
    if (!res.ok || !(res.headers.get('Content-Type') ?? '').includes('html')) return vazio
    const html = await comecoDe(res)
    const metas = (html.match(/<meta\b[^>]*>/gi) ?? []).map(tag => {
      const attr = (n: string) => tag.match(new RegExp(`\\b${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))
      const nome = attr('property') ?? attr('name'), valor = attr('content')
      return [(nome?.[1] ?? nome?.[2] ?? '').toLowerCase(), valor?.[1] ?? valor?.[2] ?? ''] as const
    })
    const meta = (n: string) => metas.find(([nome, valor]) => nome === n && valor)?.[1]
    const limpar = (s: string | undefined, max: number) => semEntidades(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
    return {
      titulo: limpar(meta('og:title') ?? html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1], 120),
      descricao: limpar(meta('og:description') ?? meta('description'), 200),
    }
  } catch {
    return vazio
  }
}

// ---- Zernio ----
// So leitura: nada aqui publica, agenda ou muda um post.

const ETAPA_DO_ZERNIO: Record<string, string> = {
  published: 'postado', partial: 'postado', scheduled: 'agendado', pending_approval: 'agendado', failed: 'agendado', draft: 'ideia',
}

function tituloDoPost(texto: string): string {
  const limpo = texto.replace(/\s+/g, ' ').trim()
  if (!limpo) return '(sem texto)'
  return limpo.length > 80 ? `${limpo.slice(0, 80).replace(/\s+\S*$/, '')}…` : limpo
}

/** A API manda os nomes ora em camelCase, ora com _: aqui vira um formato so. */
function lerPost(p: any): Linha | null {
  const id = p?.id ?? p?._id
  if (!id) return null
  const plataformas: any[] = Array.isArray(p.platforms) ? p.platforms : []
  const quando = [p.publishedAt, p.published_at, p.scheduledFor, p.scheduled_for, p.scheduledAt, p.createdAt]
    .map(v => (typeof v === 'string' ? new Date(v) : null)).find(d => d && !Number.isNaN(d.getTime()))
  const link = p.platformPostUrl ?? p.postUrl ?? plataformas.map(x => x?.platformPostUrl ?? x?.postUrl).find(Boolean)
  const texto = String(p.content ?? p.text ?? '')
  const status = String(p.status ?? '').toLowerCase()
  return {
    novo: crypto.randomUUID(), post: String(id), titulo: tituloDoPost(texto), roteiro: texto || null,
    etapa: ETAPA_DO_ZERNIO[status] ?? 'agendado', status,
    canais: [...new Set(plataformas.map(x => (typeof x === 'string' ? x : x?.platform)).filter(Boolean).map((x: string) => x.toLowerCase()))],
    data: quando ? emBrasilia(quando) : null, link: /^https?:\/\//i.test(link ?? '') ? link : null,
  }
}

/**
 * Traz os posts para o calendario. Post novo vira cartao; no que ja veio,
 * mudam data, etapa, canais e link. Titulo e roteiro ficam como o Ruan deixou.
 */
async function sincronizarConteudos(env: Env): Promise<{ novos: number; atualizados: number }> {
  if (!env.ZERNIO_API_KEY) throw new ErroApi(400, 'ZERNIO_CHAVE', 'falta ligar o Zernio ao mylife')
  const posts: Linha[] = []
  let cursor = ''
  for (let pagina = 0; pagina < 5; pagina++) {
    const url = new URL(`${env.ZERNIO_BASE_URL || 'https://zernio.com/api'}/v1/posts`)
    url.searchParams.set('limit', '100')
    if (cursor) url.searchParams.set('cursor', cursor)
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${env.ZERNIO_API_KEY}`, Accept: 'application/json' } })
      .catch(() => null)
    if (!res) throw new ErroApi(502, 'ZERNIO', 'o Zernio não respondeu, tente de novo')
    if (res.status === 401) throw new ErroApi(400, 'ZERNIO_CHAVE', 'o Zernio recusou a chave')
    if (!res.ok) throw new ErroApi(502, 'ZERNIO', `o Zernio respondeu com erro ${res.status}`)
    const corpo: any = await res.json().catch(() => null)
    const lista = [corpo, corpo?.posts, corpo?.data].find(Array.isArray) ?? []
    posts.push(...lista.map(lerPost).filter((p: Linha | null) => p !== null))
    cursor = corpo?.pagination?.nextCursor ?? corpo?.nextCursor ?? ''
    if (!cursor || !lista.length) break
  }

  // tudo num comando so: o plano da Cloudflare limita comandos por pedido
  const agora = agoraIso()
  const contar = env.DB.prepare('SELECT COUNT(*) n FROM conteudos')
  const [antes, , depois] = await env.DB.batch<{ n: number }>([
    contar,
    env.DB.prepare(
      `INSERT INTO conteudos (id, titulo, roteiro, status, canais, data, link, zernio_post_id, zernio_status, sincronizado_em, criado_em, atualizado_em)
       SELECT value->>'novo', value->>'titulo', value->>'roteiro', value->>'etapa', value->'canais', value->>'data', value->>'link', value->>'post', value->>'status', ?1, ?1, ?1
       FROM json_each(?2) WHERE true
       ON CONFLICT (zernio_post_id) DO UPDATE SET status = excluded.status, canais = excluded.canais, data = excluded.data,
         link = excluded.link, zernio_status = excluded.zernio_status, sincronizado_em = excluded.sincronizado_em`,
    ).bind(agora, JSON.stringify(posts)),
    contar,
  ])
  const novos = depois.results[0].n - antes.results[0].n
  return { novos, atualizados: new Set(posts.map(p => p.post)).size - novos }
}

/** Rotas /api/rpc/*. Para quem nao e o Ruan, e como se nao existissem. */
export async function apiTrabalho(env: Env, nome: string, a: Linha, dono: Dono): Promise<unknown> {
  if (dono !== 'eu') throw new ErroApi(404, 'ROTA', 'rota nao encontrada')
  try {
    switch (nome) {
      case 'salvar_video': return await salvarVideo(env.DB, a)
      case 'salvar_entrega': return await salvarEntrega(env.DB, a)
      case 'info_link': return await infoLink(a)
      case 'sincronizar_conteudos': return await sincronizarConteudos(env)
    }
  } catch (e) {
    throw traduzirErro(e)
  }
  throw new ErroApi(404, 'ROTA', 'rota nao encontrada')
}
