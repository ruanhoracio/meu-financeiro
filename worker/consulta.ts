// Executa no D1 as consultas que o app descreve (ver lib/supabase.ts).
// O formato do pedido e da resposta reproduz o do Supabase, para as telas
// nao precisarem mudar. Nomes de tabela e coluna sao sempre validados
// contra worker/esquema.ts; valores entram so como parametros.

import { TABELAS, ErroApi, agoraIso, codificar, decodificar } from './esquema'
import type { Dono } from './auth'

type Op = 'eq' | 'neq'

export interface Pedido {
  tabela: string
  acao: 'select' | 'insert' | 'update' | 'delete' | 'upsert'
  colunas?: string
  filtros?: { col: string; op: Op; val: unknown }[]
  /** grupos no formato do PostgREST: "dono.eq.eu,dono.eq.conjunto" */
  ou?: string[]
  ordem?: { col: string; asc: boolean }[]
  limite?: number
  valores?: Record<string, unknown> | Record<string, unknown>[]
  conflito?: string
  retornar?: boolean
}

type Linha = Record<string, unknown>

// Ordenacao de texto como a do Postgres (pt/en com acentos), que o
// SQLite nao tem: 'Água' vem junto de 'A', e nao depois de 'Z'.
const collator = new Intl.Collator('pt-BR')

function exigirTabela(nome: string, dono: Dono) {
  const tabela = Object.hasOwn(TABELAS, nome) ? TABELAS[nome] : undefined
  if (!tabela || (tabela.so && tabela.so !== dono)) throw new ErroApi(404, '42P01', `relation "${nome}" does not exist`)
  return tabela
}

function exigirColuna(tabela: string, coluna: string) {
  if (!(coluna in TABELAS[tabela].colunas)) {
    throw new ErroApi(400, '42703', `column ${tabela}.${coluna} does not exist`)
  }
  return coluna
}

function listaDeColunas(tabela: string, colunas: string | undefined): string {
  if (!colunas || colunas.trim() === '*') return '*'
  return colunas
    .split(',')
    .map(c => exigirColuna(tabela, c.trim()))
    .join(', ')
}

function sqlOp(op: string): string {
  if (op === 'eq') return '='
  if (op === 'neq') return '<>'
  throw new ErroApi(400, 'PGRST100', `operador nao suportado: ${op}`)
}

function montarWhere(p: Pedido): { sql: string; params: unknown[] } {
  const partes: string[] = []
  const params: unknown[] = []

  for (const f of p.filtros ?? []) {
    exigirColuna(p.tabela, f.col)
    partes.push(`${f.col} ${sqlOp(f.op)} ?`)
    params.push(codificar(p.tabela, f.col, f.val))
  }

  for (const grupo of p.ou ?? []) {
    const termos = grupo.split(',').map(termo => {
      const [col, op, ...resto] = termo.trim().split('.')
      exigirColuna(p.tabela, col)
      params.push(codificar(p.tabela, col, resto.join('.')))
      return `${col} ${sqlOp(op)} ?`
    })
    if (termos.length) partes.push(`(${termos.join(' OR ')})`)
  }

  return { sql: partes.length ? ` WHERE ${partes.join(' AND ')}` : '', params }
}

function exigirFiltro(p: Pedido) {
  if (!(p.filtros?.length || p.ou?.length)) {
    throw new ErroApi(400, '21000', `${p.acao.toUpperCase()} requires a WHERE clause`)
  }
}

function paraLista(valores: Pedido['valores']): Linha[] {
  if (!valores) throw new ErroApi(400, 'PGRST102', 'pedido sem valores')
  return Array.isArray(valores) ? valores : [valores]
}

/** Colunas enviadas pelo app, ja validadas e sem `undefined`. */
function colunasEnviadas(tabela: string, linha: Linha): string[] {
  return Object.keys(linha)
    .filter(c => linha[c] !== undefined)
    .map(c => exigirColuna(tabela, c))
}

/** Completa id e datas automaticas, como os DEFAULT do Postgres faziam. */
function comPadroes(tabela: string, linha: Linha): Linha {
  const def = TABELAS[tabela]
  const completa: Linha = { ...linha }
  if (def.idAuto && (completa.id === undefined || completa.id === null)) completa.id = crypto.randomUUID()
  for (const coluna of def.agora) {
    if (completa[coluna] === undefined) completa[coluna] = agoraIso()
  }
  return completa
}

export function traduzirErro(e: unknown): ErroApi {
  if (e instanceof ErroApi) return e
  const msg = e instanceof Error ? e.message : String(e)
  if (msg.includes('UNIQUE constraint failed')) return new ErroApi(409, '23505', msg)
  if (msg.includes('FOREIGN KEY constraint failed')) return new ErroApi(409, '23503', msg)
  if (msg.includes('NOT NULL constraint failed')) return new ErroApi(400, '23502', msg)
  if (msg.includes('CHECK constraint failed')) return new ErroApi(400, '23514', msg)
  return new ErroApi(500, 'D1', msg)
}

async function selecionar(db: D1Database, p: Pedido): Promise<Linha[]> {
  const where = montarWhere(p)
  const ordem = p.ordem ?? []
  ordem.forEach(o => exigirColuna(p.tabela, o.col))

  // Ordenar por texto exige o collator: busca tudo e ordena aqui.
  const porTexto = ordem.some(o => TABELAS[p.tabela].colunas[o.col] === 'text')

  let sql = `SELECT ${porTexto ? '*' : listaDeColunas(p.tabela, p.colunas)} FROM ${p.tabela}${where.sql}`
  const params = [...where.params]

  if (!porTexto) {
    // NULLS como no Postgres: por ultimo no ASC, primeiro no DESC.
    // rowid desempata na ordem de insercao.
    const termos = ordem.map(o => `${o.col} ${o.asc ? 'ASC NULLS LAST' : 'DESC NULLS FIRST'}`)
    sql += ` ORDER BY ${[...termos, 'rowid'].join(', ')}`
    if (p.limite !== undefined) {
      sql += ' LIMIT ?'
      params.push(Math.max(0, Math.trunc(Number(p.limite))))
    }
  } else {
    sql += ' ORDER BY rowid'
  }

  const { results } = await db.prepare(sql).bind(...params).all<Linha>()
  let linhas = results.map(l => decodificar(p.tabela, l))

  if (porTexto) {
    linhas.sort((a, b) => {
      for (const o of ordem) {
        const x = a[o.col], y = b[o.col]
        if (x === y) continue
        if (x === null) return o.asc ? 1 : -1
        if (y === null) return o.asc ? -1 : 1
        const c = typeof x === 'string' && typeof y === 'string' ? collator.compare(x, y) : x! < y! ? -1 : 1
        if (c !== 0) return o.asc ? c : -c
      }
      return 0
    })
    if (p.limite !== undefined) linhas = linhas.slice(0, Math.max(0, Math.trunc(Number(p.limite))))
    const lista = listaDeColunas(p.tabela, p.colunas)
    if (lista !== '*') {
      const manter = lista.split(', ')
      linhas = linhas.map(l => Object.fromEntries(manter.map(c => [c, l[c]])))
    }
  }

  return linhas
}

async function inserir(db: D1Database, p: Pedido, upsert: boolean): Promise<Linha[] | null> {
  const linhas = paraLista(p.valores)
  if (linhas.length === 0) return p.retornar ? [] : null

  const alvo = upsert
    ? (p.conflito ?? 'id').split(',').map(c => exigirColuna(p.tabela, c.trim()))
    : []
  const retorno = p.retornar ? ` RETURNING ${listaDeColunas(p.tabela, p.colunas)}` : ''

  const comandos = linhas.map(original => {
    const enviadas = colunasEnviadas(p.tabela, original)
    const linha = comPadroes(p.tabela, original)
    const colunas = Object.keys(linha).filter(c => linha[c] !== undefined)

    let sql = `INSERT INTO ${p.tabela} (${colunas.join(', ')}) VALUES (${colunas.map(() => '?').join(', ')})`
    if (upsert) {
      // Em conflito, atualiza so o que o app enviou: id e datas gerados
      // aqui nao podem sobrescrever os da linha que ja existe.
      const atualizar = enviadas.filter(c => !alvo.includes(c))
      sql += ` ON CONFLICT (${alvo.join(', ')}) DO ` +
        (atualizar.length
          ? `UPDATE SET ${atualizar.map(c => `${c} = excluded.${c}`).join(', ')}`
          : 'NOTHING')
    }
    return db.prepare(sql + retorno).bind(...colunas.map(c => codificar(p.tabela, c, linha[c])))
  })

  const resultados = await db.batch<Linha>(comandos)
  if (!p.retornar) return null
  return resultados.flatMap(r => r.results).map(l => decodificar(p.tabela, l))
}

async function atualizar(db: D1Database, p: Pedido): Promise<Linha[] | null> {
  exigirFiltro(p)
  const valores = paraLista(p.valores)[0]
  const colunas = colunasEnviadas(p.tabela, valores)
  if (colunas.length === 0) throw new ErroApi(400, 'PGRST102', 'nada para atualizar')

  const where = montarWhere(p)
  const sql = `UPDATE ${p.tabela} SET ${colunas.map(c => `${c} = ?`).join(', ')}${where.sql}` +
    (p.retornar ? ` RETURNING ${listaDeColunas(p.tabela, p.colunas)}` : '')
  const params = [...colunas.map(c => codificar(p.tabela, c, valores[c])), ...where.params]

  const { results } = await db.prepare(sql).bind(...params).all<Linha>()
  return p.retornar ? results.map(l => decodificar(p.tabela, l)) : null
}

async function apagar(db: D1Database, p: Pedido): Promise<Linha[] | null> {
  exigirFiltro(p)
  const where = montarWhere(p)
  const sql = `DELETE FROM ${p.tabela}${where.sql}` +
    (p.retornar ? ` RETURNING ${listaDeColunas(p.tabela, p.colunas)}` : '')
  const { results } = await db.prepare(sql).bind(...where.params).all<Linha>()
  return p.retornar ? results.map(l => decodificar(p.tabela, l)) : null
}

/** `dono` e o perfil da sessao, nunca algo que veio no pedido. */
export async function executar(db: D1Database, p: Pedido, dono: Dono): Promise<Linha[] | null> {
  exigirTabela(p.tabela, dono)
  try {
    switch (p.acao) {
      case 'select': return await selecionar(db, p)
      case 'insert': return await inserir(db, p, false)
      case 'upsert': return await inserir(db, p, true)
      case 'update': return await atualizar(db, p)
      case 'delete': return await apagar(db, p)
      default: throw new ErroApi(400, 'PGRST100', 'acao desconhecida')
    }
  } catch (e) {
    throw traduzirErro(e)
  }
}

/** Equivalente a funcao salvar_cofrinho do Supabase: cria ou edita. */
export async function salvarCofrinho(db: D1Database, a: Record<string, unknown>, dono: Dono): Promise<Linha[]> {
  const campos = {
    nome: a.p_nome,
    icone: a.p_icone ?? '🏆',
    cor: a.p_cor ?? '#820AD1',
    valor_alvo: a.p_valor_alvo,
    data_fim: a.p_data_fim ?? null,
    descricao: a.p_descricao ?? null,
  }
  if (a.p_id === null || a.p_id === undefined) {
    const criado = await executar(db, {
      tabela: 'cofrinhos', acao: 'insert', valores: { ...campos, valor_atual: 0 }, retornar: true,
    }, dono)
    return criado ?? []
  }
  const editado = await executar(db, {
    tabela: 'cofrinhos', acao: 'update', valores: campos,
    filtros: [{ col: 'id', op: 'eq', val: a.p_id }], retornar: true,
  }, dono)
  return editado ?? []
}
