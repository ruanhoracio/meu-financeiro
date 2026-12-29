// Mantem no D1 uma copia dos dados bancarios que a Pluggy (Open Finance)
// disponibiliza, para o painel "Meu Nubank". Cada perfil tem a sua conexao
// e so enxerga a propria. So leitura: nada aqui cria pagamento ou
// transferencia.
//
// A cada 10 min (cron) o Worker pergunta a Pluggy se ha algo novo. Isso le
// so o que a Pluggy ja tem guardado, e a copia so e regravada quando ela
// realmente atualizou.
//
// QUANDO a Pluggy busca dados novos no banco nao depende deste app: as
// conexoes sao do tipo "MeuPluggy" (uso pessoal), que a Pluggy atualiza
// sozinha uma vez por dia e que recusam pedido de atualizacao pela API
// (400 MEU_PLUGGY_ITEM_UPDATE_NOT_ALLOWED, com a chave ou com connect token;
// conferido em 27/12/2026). Conexao direta so no plano pago. O app mostra a hora da ultima leitura
// e a da proxima.

import { ErroApi, agoraIso } from './esquema'
import { lancarCartao } from './cartao'
import {
  COLUNAS_CONTA, COLUNAS_TRANSACAO, COLUNAS_FATURA, COLUNAS_INVESTIMENTO,
  linhaConta, linhaTransacao, linhaFatura, linhaInvestimento, sqlGravar,
} from './pluggy-mapa'

const API = 'https://api.pluggy.ai'

const JANELA_DIAS = { BANK: 10, CREDIT: 60 } as const
const VERIFICAR_ESPERA_S = 5

type Dono = 'eu' | 'esposa'
type Estado = Record<string, string>
type Json = Record<string, any>

// ----------------------------------------------------------------- estado

async function lerEstado(db: D1Database): Promise<Estado> {
  const { results } = await db.prepare('SELECT chave, valor FROM pluggy_estado').all<{ chave: string; valor: string }>()
  return Object.fromEntries(results.map(r => [r.chave, r.valor]))
}

function gravar(db: D1Database, valores: Record<string, string | null>): D1PreparedStatement[] {
  const pares = Object.entries(valores)
  return [
    db.prepare(
      `INSERT INTO pluggy_estado (chave, valor) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]')
       FROM json_each(?) WHERE true ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor`,
    ).bind(JSON.stringify(pares.filter(([, v]) => v !== null))),
    db.prepare('DELETE FROM pluggy_estado WHERE chave IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(pares.filter(([, v]) => v === null).map(([k]) => k))),
  ]
}

type Conexao = { dono: Dono; itemId: string; clientId: string; clientSecret: string }

/**
 * Conexoes configuradas, uma por perfil, cada uma com a propria credencial:
 * a Pluggy so libera pela API o banco do titular do CPF verificado, entao
 * cada pessoa usa a sua conta do Meu Pluggy.
 */
function conexoes(env: Env): Conexao[] {
  const todas: Conexao[] = [
    { dono: 'eu', itemId: env.PLUGGY_ITEM_ID, clientId: env.PLUGGY_CLIENT_ID, clientSecret: env.PLUGGY_CLIENT_SECRET },
    { dono: 'esposa', itemId: env.PLUGGY_ESPOSA_ITEM_ID, clientId: env.PLUGGY_ESPOSA_CLIENT_ID, clientSecret: env.PLUGGY_ESPOSA_CLIENT_SECRET },
  ]
  return todas.filter(c => c.itemId && c.clientId && c.clientSecret)
}

/** Estado de um perfil: as chaves sao guardadas com o prefixo "<dono>:". */
const doDono = (est: Estado, dono: Dono) =>
  Object.fromEntries(Object.entries(est).filter(([k]) => k.startsWith(dono + ':')).map(([k, v]) => [k.slice(dono.length + 1), v]))
const comPrefixo = (dono: Dono, valores: Record<string, string | null>) =>
  Object.fromEntries(Object.entries(valores).map(([k, v]) => [`${dono}:${k}`, v]))

// ----------------------------------------------------------------- pluggy

/** A chave de API vale 2 h: guarda e reaproveita para nao autenticar a cada 10 min. */
async function chaveApi(env: Env, meu: Estado, c: Conexao): Promise<string> {
  if (meu.api_key && meu.api_key_ate && new Date(meu.api_key_ate) > new Date()) return meu.api_key

  const res = await fetch(`${API}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: c.clientId, clientSecret: c.clientSecret }),
  })
  const corpo = (await res.json().catch(() => ({}))) as Json
  if (!res.ok || !corpo.apiKey) {
    const expirou = corpo.codeDescription === 'CLIENT_SECRET_EXPIRED'
    throw new Error(expirou
      ? 'A chave da Pluggy (client secret) expirou. Gere uma nova em meu.pluggy.ai.'
      : `A Pluggy recusou as credenciais (${res.status}).`)
  }
  await env.DB.batch(gravar(env.DB, comPrefixo(c.dono, {
    api_key: corpo.apiKey,
    api_key_ate: new Date(Date.now() + 100 * 60_000).toISOString(),
  })))
  return corpo.apiKey
}

async function pluggy(chave: string, rota: string, init?: RequestInit): Promise<Json> {
  const res = await fetch(API + rota, { ...init, headers: { 'X-API-KEY': chave, 'Content-Type': 'application/json' } })
  const corpo = (await res.json().catch(() => ({}))) as Json
  if (!res.ok) throw new Error(`Pluggy ${res.status} em ${rota.split('?')[0]}: ${corpo.message ?? ''}`.trim())
  return corpo
}

/** Regrava contas, faturas e a janela recente de transacoes de um item. */
async function sincronizarItem(env: Env, chave: string, itemId: string, dono: Dono): Promise<void> {
  const transacoes: unknown[][] = [], listaFaturas: unknown[][] = [], sumiram: string[] = []

  const contas = (await pluggy(chave, `/accounts?itemId=${itemId}`)).results as Json[]
  for (const c of contas) {
    // Janela recente: o que mudou la dentro e regravado, e o que sumiu e
    // apagado (compras de cartao sao recriadas com outro id no fechamento
    // da fatura). O historico anterior a janela nao e tocado.
    const dias = JANELA_DIAS[c.type as keyof typeof JANELA_DIAS] ?? 10
    const desde = new Date(Date.now() - dias * 86_400_000).toISOString().slice(0, 10)
    const recebidas = new Map<string, Json>()
    for (let consulta: string | null = `?accountId=${c.id}&dateFrom=${desde}`; consulta; ) {
      const pagina = await pluggy(chave, `/v2/transactions${consulta}`)
      for (const t of pagina.results as Json[]) recebidas.set(t.id, t)
      consulta = pagina.next ?? null
    }

    const { results: guardadas } = await env.DB
      .prepare('SELECT id, data, alterado_em FROM pluggy_transacoes WHERE conta_id = ? AND data >= ?')
      .bind(c.id, desde).all<{ id: string; data: string; alterado_em: string | null }>()
    const jaTenho = new Map(guardadas.map(g => [g.id, g.alterado_em]))

    for (const t of recebidas.values()) {
      if (jaTenho.get(t.id) === (t.updatedAt ?? null)) continue
      transacoes.push(linhaTransacao(t))
    }
    // margem de um dia na borda da janela, para nao apagar por diferenca de fuso
    const borda = new Date(Date.now() - (dias - 1) * 86_400_000).toISOString().slice(0, 10)
    for (const g of guardadas) {
      if (!recebidas.has(g.id) && g.data >= borda) sumiram.push(g.id)
    }

    if (c.type === 'CREDIT') {
      const faturas = (await pluggy(chave, `/bills?accountId=${c.id}`)).results as Json[]
      for (const f of faturas) listaFaturas.push(linhaFatura(f, c.id))
    }
  }

  // Listas em JSON: poucos comandos por execucao, seja qual for o volume.
  await env.DB.batch([
    env.DB.prepare(sqlGravar('pluggy_contas', COLUNAS_CONTA)).bind(JSON.stringify(contas.map(c => linhaConta(c, dono)))),
    env.DB.prepare('DELETE FROM pluggy_transacoes WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(sumiram)),
    env.DB.prepare(sqlGravar('pluggy_transacoes', COLUNAS_TRANSACAO)).bind(JSON.stringify(transacoes)),
    env.DB.prepare(sqlGravar('pluggy_faturas', COLUNAS_FATURA)).bind(JSON.stringify(listaFaturas)),
  ])
}

/** Refaz a lista do que esta guardado (caixinhas); as ja resgatadas vem zeradas e ficam de fora. */
async function sincronizarInvestimentos(env: Env, chave: string, itemId: string, dono: Dono): Promise<void> {
  const ativos: Json[] = []
  for (let pagina = 1, paginas = 1; pagina <= paginas; pagina++) {
    const r = await pluggy(chave, `/investments?itemId=${itemId}&pageSize=500&page=${pagina}`)
    ativos.push(...(r.results as Json[]).filter(i => i.balance > 0))
    paginas = r.totalPages ?? 1
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM pluggy_investimentos WHERE dono = ?').bind(dono),
    env.DB.prepare(sqlGravar('pluggy_investimentos', COLUNAS_INVESTIMENTO))
      .bind(JSON.stringify(ativos.map(i => linhaInvestimento(i, dono)))),
  ])
}

/**
 * Pergunta a Pluggy o estado de cada conexao e, se ela atualizou desde a
 * ultima vez, traz os dados. Barato: quando nada mudou e uma leitura por
 * conexao. `so` limita a um perfil.
 */
export async function verificar(env: Env, so?: Dono): Promise<void> {
  const est = await lerEstado(env.DB)
  for (const conexao of conexoes(env)) {
    const { dono, itemId } = conexao
    if (so && dono !== so) continue
    const meu = doDono(est, dono)
    try {
      const chave = await chaveApi(env, meu, conexao)
      const item = await pluggy(chave, `/items/${itemId}`)
      const parada = item.status === 'LOGIN_ERROR' || item.status === 'OUTDATED'
      let sincronizou = false
      if (item.lastUpdatedAt && item.lastUpdatedAt !== meu.banco_atualizado_em) {
        await sincronizarItem(env, chave, itemId, dono)
        sincronizou = true
      }
      // controle proprio: se so esta parte falhar, cartao e conta seguem em dia
      // e ela tenta de novo no proximo ciclo
      let investimentosEm = meu.investimentos_em ?? null
      if (item.lastUpdatedAt && item.lastUpdatedAt !== investimentosEm) {
        try {
          await sincronizarInvestimentos(env, chave, itemId, dono)
          investimentosEm = item.lastUpdatedAt
        } catch (e) { console.error('investimentos', dono, e instanceof Error ? e.message : e) }
      }
      await lancarCartao(env.DB, dono)
      await env.DB.batch(gravar(env.DB, comPrefixo(dono, {
        verificado_em: agoraIso(),
        item_status: item.status ?? null,
        proxima_leitura: item.nextAutoSyncAt ?? null,
        investimentos_em: investimentosEm,
        erro: parada ? (item.error?.message ?? item.executionStatus ?? item.status) : null,
        ...(sincronizou ? { banco_atualizado_em: item.lastUpdatedAt, sincronizado_em: agoraIso() } : {}),
      })))
    } catch (e) {
      await env.DB.batch(gravar(env.DB, comPrefixo(dono, {
        verificado_em: agoraIso(),
        erro: e instanceof Error ? e.message : String(e),
        api_key: null, // se foi a chave que caiu, a proxima tentativa pega outra
      })))
    }
  }
}

/** Roda a cada 10 min pelo cron. */
export async function tick(env: Env): Promise<void> {
  await verificar(env)
}

// -------------------------------------------------------------------- api

function resumoEstado(est: Estado, dono: Dono) {
  const meu = doDono(est, dono)
  return {
    sincronizadoEm: meu.sincronizado_em ?? null,
    verificadoEm: meu.verificado_em ?? null,
    bancoAtualizadoEm: meu.banco_atualizado_em ?? null,
    proximaLeitura: meu.proxima_leitura ?? null,
    statusConexao: meu.item_status ?? null,
    erro: meu.erro ?? null,
  }
}

/** Mes 'YYYY-MM' no horario de Brasilia (UTC-3) como intervalo em UTC. */
function intervaloDoMes(mes: string): [string, string] {
  if (!/^\d{4}-\d{2}$/.test(mes)) throw new ErroApi(400, 'BANCO', 'mes invalido')
  const [ano, m] = mes.split('-').map(Number)
  return [new Date(Date.UTC(ano, m - 1, 1, 3)).toISOString(), new Date(Date.UTC(ano, m, 1, 3)).toISOString()]
}

export async function apiBanco(request: Request, env: Env, rota: string, dono: Dono): Promise<unknown> {
  // cada perfil enxerga so o banco conectado a ele
  if (!conexoes(env).some(c => c.dono === dono)) {
    throw new ErroApi(404, 'BANCO_SEM_CONEXAO', 'Nenhum banco conectado a este perfil.')
  }

  const url = new URL(request.url)
  const metodo = request.method

  if (rota === '/api/banco' && metodo === 'GET') {
    const [contas, faturas, cartao, investimentos, est] = await Promise.all([
      env.DB.prepare('SELECT * FROM pluggy_contas WHERE dono = ? ORDER BY tipo DESC').bind(dono).all(),
      env.DB.prepare(
        `SELECT f.* FROM pluggy_faturas f JOIN pluggy_contas c ON c.id = f.conta_id
         WHERE c.dono = ? ORDER BY f.vencimento DESC LIMIT 12`,
      ).bind(dono).all(),
      // compras das faturas recentes e futuras: e o que a aba do cartao mostra
      env.DB.prepare(
        `SELECT t.* FROM pluggy_transacoes t JOIN pluggy_contas c ON c.id = t.conta_id
         WHERE c.dono = ? AND c.tipo = 'CREDIT' AND t.data >= ? ORDER BY t.data DESC`,
      ).bind(dono, new Date(Date.now() - 75 * 86_400_000).toISOString().slice(0, 10)).all(),
      env.DB.prepare('SELECT * FROM pluggy_investimentos WHERE dono = ? ORDER BY saldo DESC').bind(dono).all(),
      lerEstado(env.DB),
    ])
    return {
      contas: contas.results, faturas: faturas.results, cartao: cartao.results,
      // null = ainda nao lido; lista vazia = nada guardado
      investimentos: doDono(est, dono).investimentos_em ? investimentos.results : null,
      estado: resumoEstado(est, dono),
    }
  }

  if (rota === '/api/banco/transacoes' && metodo === 'GET') {
    const [de, ate] = intervaloDoMes(url.searchParams.get('mes') ?? '')
    // a conta precisa ser do proprio perfil
    const { results } = await env.DB.prepare(
      `SELECT t.* FROM pluggy_transacoes t JOIN pluggy_contas c ON c.id = t.conta_id
       WHERE c.dono = ? AND t.conta_id = ? AND t.data >= ? AND t.data < ? ORDER BY t.data DESC`,
    ).bind(dono, url.searchParams.get('conta') ?? '', de, ate).all()
    return { transacoes: results }
  }

  // Chamado ao abrir a tela e pelo botao "Conferir": pergunta a Pluggy agora,
  // sem esperar o proximo ciclo de 10 min. Nao gasta cota do banco.
  if (rota === '/api/banco/verificar' && metodo === 'POST') {
    const meu = doDono(await lerEstado(env.DB), dono)
    const recente = meu.verificado_em && Date.now() - Date.parse(meu.verificado_em) < VERIFICAR_ESPERA_S * 1000
    if (!recente) await verificar(env, dono)
    return { estado: resumoEstado(await lerEstado(env.DB), dono) }
  }

  throw new ErroApi(404, 'ROTA', 'rota nao encontrada')
}
