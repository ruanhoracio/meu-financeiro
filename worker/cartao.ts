// Transforma as compras do cartao lidas do banco em lancamentos do app
// (origem 'cartao'), que alimentam Cartao de Credito, Dashboard e Resumo.
// Substitui a importacao manual do extrato.
//
// - Comeca na fatura INICIO: as anteriores foram importadas a mão ou zeradas.
// - Uma compra e lancada uma vez so. Apagada no app, nao volta.
// - Categoria e "pago" alterados no app sao preservados; do banco so vem
//   correcao de valor e de mes da fatura.

import { agoraIso } from './esquema'

const INICIO = '2027-01'

type Compra = {
  id: string; data: string; descricao: string | null; valor: number; categoria: string | null
  parcela: number | null; parcelas: number | null; data_compra: string | null; fatura: string
}
type Lancado = { transacao_id: string; lancamento_id: string; chave: string; valor: number; fatura: string }
type Categoria = { id: string; nome: string; keywords: string | null }

const CATEGORIA_DO_BANCO: Record<string, string> = {
  'Groceries': 'Mercado', 'Gas stations': 'Transporte', 'Tolls and in vehicle payment': 'Transporte',
  'Vehicle maintenance': 'Transporte', 'Eating out': 'Alimentação', 'Pharmacy': 'Saúde',
  'Clothing': 'Roupas & Sapatos', 'Digital services': 'Streaming',
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function categorizar(c: Compra, categorias: Categoria[]): string | null {
  const nome = CATEGORIA_DO_BANCO[c.categoria ?? '']
  const doBanco = nome && categorias.find(k => k.nome === nome)
  if (doBanco) return doBanco.id
  // palavra inteira: "oi" nao pode casar com "Boi na Brasa"
  const texto = ` ${semAcento(c.descricao ?? '').replace(/[^a-z0-9]+/g, ' ')} `
  for (const k of categorias) {
    if (k.nome === 'Cartão de Crédito') continue
    const palavras = JSON.parse(k.keywords || '[]') as string[]
    if (palavras.some(p => p && texto.includes(` ${semAcento(p).replace(/[^a-z0-9]+/g, ' ').trim()} `))) return k.id
  }
  return null
}

const chaveDe = (c: Compra) =>
  `${semAcento(c.descricao ?? '')}|${c.valor.toFixed(2)}|${(c.data_compra ?? c.data).slice(0, 10)}`

export async function lancarCartao(db: D1Database, dono: string): Promise<void> {
  const [novas, orfaos, mudaram, categorias, perfil] = await db.batch<any>([
    db.prepare(
      `SELECT t.* FROM pluggy_transacoes t JOIN pluggy_contas c ON c.id = t.conta_id
       LEFT JOIN pluggy_lancados l ON l.transacao_id = t.id
       WHERE c.dono = ? AND c.tipo = 'CREDIT' AND t.tipo = 'DEBIT' AND t.fatura >= ? AND l.transacao_id IS NULL
       ORDER BY t.data`,
    ).bind(dono, INICIO),
    db.prepare(
      `SELECT l.* FROM pluggy_lancados l LEFT JOIN pluggy_transacoes t ON t.id = l.transacao_id
       WHERE l.dono = ? AND t.id IS NULL`,
    ).bind(dono),
    db.prepare(
      `SELECT l.transacao_id, l.lancamento_id, t.valor, t.fatura FROM pluggy_lancados l
       JOIN pluggy_transacoes t ON t.id = l.transacao_id
       WHERE l.dono = ? AND t.fatura IS NOT NULL AND (t.valor <> l.valor OR t.fatura <> l.fatura)`,
    ).bind(dono),
    db.prepare('SELECT id, nome, keywords FROM categorias'),
    db.prepare('SELECT id FROM perfis WHERE dono = ?').bind(dono),
  ])

  const compras = novas.results as Compra[]
  const perdidos = orfaos.results as Lancado[]
  if (!compras.length && !perdidos.length && !mudaram.results.length) return

  // O banco recria compras com outro id quando a fatura fecha: se uma nova e
  // igual a uma que sumiu, e a mesma compra, e o lancamento continua o mesmo.
  const religar: { de: string; para: string; lancamento: string; fatura: string }[] = []
  const inserir: Compra[] = []
  for (const c of compras) {
    const i = perdidos.findIndex(p => p.chave === chaveDe(c))
    if (i === -1) { inserir.push(c); continue }
    const [p] = perdidos.splice(i, 1)
    religar.push({ de: p.transacao_id, para: c.id, lancamento: p.lancamento_id, fatura: c.fatura })
  }

  const linhas = inserir.map(c => ({
    id: crypto.randomUUID(),
    tx: c.id,
    chave: chaveDe(c),
    fatura: c.fatura,
    mes: Number(c.fatura.slice(5, 7)),
    ano: Number(c.fatura.slice(0, 4)),
    valor: c.valor,
    categoria: categorizar(c, categorias.results as Categoria[]),
    descricao: c.parcelas
      ? `${(c.descricao ?? '').replace(/\s\d+\/\d+$/, '')} - Parcela ${c.parcela}/${c.parcelas}`
      : c.descricao,
    // data da compra: a lista fica da mais recente para a mais antiga
    criado: (c.data_compra ?? c.data).replace('Z', '+00:00') || agoraIso(),
  }))

  // Listas vao como um parametro JSON: poucos comandos, seja qual for o tamanho.
  const j = JSON.stringify
  const mudancas = [
    ...mudaram.results.map((m: any) => ({ tx: m.transacao_id, lancamento: m.lancamento_id, valor: m.valor, fatura: m.fatura })),
    ...religar.map(r => ({ tx: r.para, lancamento: r.lancamento, valor: compras.find(c => c.id === r.para)!.valor, fatura: r.fatura })),
  ]
  await db.batch([
    db.prepare(
      `UPDATE pluggy_lancados SET transacao_id = (SELECT value ->> 'para' FROM json_each(?1) WHERE value ->> 'de' = transacao_id)
       WHERE transacao_id IN (SELECT value ->> 'de' FROM json_each(?1))`,
    ).bind(j(religar)),
    db.prepare(
      `UPDATE lancamentos SET (valor, mes, ano) = (
         SELECT value ->> 'valor', CAST(substr(value ->> 'fatura', 6, 2) AS INTEGER), CAST(substr(value ->> 'fatura', 1, 4) AS INTEGER)
         FROM json_each(?1) WHERE value ->> 'lancamento' = lancamentos.id)
       WHERE id IN (SELECT value ->> 'lancamento' FROM json_each(?1))`,
    ).bind(j(mudancas)),
    db.prepare(
      `UPDATE pluggy_lancados SET (valor, fatura) = (
         SELECT value ->> 'valor', value ->> 'fatura' FROM json_each(?1) WHERE value ->> 'tx' = transacao_id)
       WHERE transacao_id IN (SELECT value ->> 'tx' FROM json_each(?1))`,
    ).bind(j(mudancas)),
    // sumiu do banco de vez (compra cancelada): sai do app, a menos que ja paga
    db.prepare(`DELETE FROM lancamentos WHERE status <> 'pago' AND id IN (SELECT value FROM json_each(?))`)
      .bind(j(perdidos.map(p => p.lancamento_id))),
    db.prepare('DELETE FROM pluggy_lancados WHERE transacao_id IN (SELECT value FROM json_each(?))')
      .bind(j(perdidos.map(p => p.transacao_id))),
    db.prepare(
      `INSERT INTO lancamentos (id, user_id, dono, mes, ano, categoria_id, descricao, valor, tipo, status, origem, created_at)
       SELECT value ->> 'id', ?2, ?3, value ->> 'mes', value ->> 'ano', value ->> 'categoria', value ->> 'descricao',
              value ->> 'valor', 'parcela_unica', 'aguardando', 'cartao', value ->> 'criado' FROM json_each(?1)`,
    ).bind(j(linhas), perfil.results[0]?.id ?? null, dono),
    db.prepare(
      `INSERT INTO pluggy_lancados (transacao_id, lancamento_id, dono, chave, valor, fatura)
       SELECT value ->> 'tx', value ->> 'id', ?2, value ->> 'chave', value ->> 'valor', value ->> 'fatura' FROM json_each(?1)`,
    ).bind(j(linhas), dono),
  ])
}
