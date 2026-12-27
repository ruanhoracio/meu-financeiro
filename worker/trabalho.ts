// Regras do trabalho do Ruan que nao cabem numa consulta simples:
// - video e entrega do mes andam juntos, gravados na mesma transacao;
// - titulo e descricao de um link, lidos do proprio site.

import { ErroApi, agoraIso, codificar, decodificar } from './esquema'
import { traduzirErro } from './consulta'
import { abrirCofre, excluirCofre, favoritarCofre, salvarCofre, trocarSenhaCofre } from './cofre'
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

/** Rotas /api/rpc/*. Para quem nao e o Ruan, e como se nao existissem. */
export async function apiTrabalho(env: Env, nome: string, a: Linha, dono: Dono): Promise<unknown> {
  if (dono !== 'eu') throw new ErroApi(404, 'ROTA', 'rota nao encontrada')
  try {
    switch (nome) {
      case 'salvar_video': return await salvarVideo(env.DB, a)
      case 'salvar_entrega': return await salvarEntrega(env.DB, a)
      case 'info_link': return await infoLink(a)
      case 'abrir_cofre': return await abrirCofre(env.DB)
      case 'salvar_cofre': return await salvarCofre(env.DB, a)
      case 'favoritar_cofre': return await favoritarCofre(env.DB, a)
      case 'excluir_cofre': return await excluirCofre(env.DB, a)
      case 'trocar_senha_cofre': return await trocarSenhaCofre(env.DB, a)
    }
  } catch (e) {
    throw traduzirErro(e)
  }
  throw new ErroApi(404, 'ROTA', 'rota nao encontrada')
}
