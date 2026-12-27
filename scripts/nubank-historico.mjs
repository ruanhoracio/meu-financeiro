// Carrega no D1 o historico completo do Nubank que a Pluggy tem (ate 12
// meses). O Worker so mantem em dia a janela recente; esta carga traz o
// passado, e pode ser repetida sem duplicar nada.
//
//   node scripts/nubank-historico.mjs --local | --remote
//
// So le da Pluggy. Usa as credenciais de .dev.vars.

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import {
  COLUNAS_CONTA, COLUNAS_TRANSACAO, COLUNAS_FATURA, linhaConta, linhaTransacao, linhaFatura,
} from '../worker/pluggy-mapa.ts'

const raiz = path.resolve(import.meta.dirname, '..')
const alvo = process.argv.includes('--remote') ? '--remote' : process.argv.includes('--local') ? '--local' : null
if (!alvo) { console.error('Informe --local ou --remote.'); process.exit(1) }

const env = Object.fromEntries(
  readFileSync(path.join(raiz, '.dev.vars'), 'utf8')
    .split('\n').filter(l => l.includes('=') && !l.startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)

function wrangler(args, json = false) {
  const saida = execFileSync(process.execPath, [path.join(raiz, 'node_modules/.bin/wrangler'), ...args], {
    cwd: raiz, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env, XDG_CONFIG_HOME: path.join(homedir(), '.config/meu-financeiro-cf'),
      WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false', CI: 'true',
    },
  })
  return json ? JSON.parse(saida.slice(saida.indexOf('[')))[0].results : saida
}

const API = 'https://api.pluggy.ai'
const conexoes = [
  { dono: 'eu', itemId: env.PLUGGY_ITEM_ID, id: env.PLUGGY_CLIENT_ID, segredo: env.PLUGGY_CLIENT_SECRET },
  { dono: 'esposa', itemId: env.PLUGGY_ESPOSA_ITEM_ID, id: env.PLUGGY_ESPOSA_CLIENT_ID, segredo: env.PLUGGY_ESPOSA_CLIENT_SECRET },
].filter(c => c.itemId && c.id && c.segredo)

let chave
async function autenticar(c) {
  const r = await fetch(`${API}/auth`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: c.id, clientSecret: c.segredo }),
  }).then(r => r.json())
  if (!r.apiKey) { console.error(`A Pluggy recusou as credenciais do perfil ${c.dono}.`); process.exit(1) }
  chave = r.apiKey
}
const get = async rota => {
  const res = await fetch(API + rota, { headers: { 'X-API-KEY': chave } })
  if (!res.ok) throw new Error(`Pluggy ${res.status} em ${rota.split('?')[0]}`)
  return res.json()
}

const literal = v => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`)
const inserir = (tabela, colunas, linha) => `INSERT OR REPLACE INTO ${tabela} (${colunas.join(', ')}) VALUES (${linha.map(literal).join(', ')});`

const desde = new Date(Date.now() - 366 * 86_400_000).toISOString().slice(0, 10)
const sql = []
const resumo = []
const marcas = []

for (const conexao of conexoes) {
  const { dono, itemId } = conexao
  await autenticar(conexao)
  const item = await get(`/items/${itemId}`)
  marcas.push([dono, item])
  for (const c of (await get(`/accounts?itemId=${itemId}`)).results) {
    sql.push(inserir('pluggy_contas', COLUNAS_CONTA, linhaConta(c, dono)))
    let n = 0, total = 0
    for (let consulta = `?accountId=${c.id}&dateFrom=${desde}`; consulta; ) {
      const pagina = await get(`/v2/transactions${consulta}`)
      for (const t of pagina.results) {
        sql.push(inserir('pluggy_transacoes', COLUNAS_TRANSACAO, linhaTransacao(t)))
        n++; total += Math.round(t.amount * 100)
      }
      consulta = pagina.next
    }
    let faturas = 0
    if (c.type === 'CREDIT') {
      for (const f of (await get(`/bills?accountId=${c.id}`)).results) {
        sql.push(inserir('pluggy_faturas', COLUNAS_FATURA, linhaFatura(f, c.id)))
        faturas++
      }
    }
    resumo.push({ id: c.id, dono, tipo: c.type, n, total: total / 100, faturas })
  }
}
const agora = new Date().toISOString().replace('Z', '+00:00')
for (const [dono, item] of marcas) {
  const estado = {
    banco_atualizado_em: item.lastUpdatedAt, sincronizado_em: agora, verificado_em: agora,
    item_status: item.status, proxima_leitura: item.nextAutoSyncAt,
  }
  for (const [chave, valor] of Object.entries(estado)) {
    if (!valor) continue
    sql.push(`INSERT INTO pluggy_estado (chave, valor) VALUES ('${dono}:${chave}', '${valor}') ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor;`)
  }
}

const pasta = path.join(raiz, 'backups')
mkdirSync(pasta, { recursive: true })
const arquivo = path.join(pasta, 'nubank-historico.sql')
writeFileSync(arquivo, sql.join('\n') + '\n')

console.log(`\nGravando no D1 (${alvo})`)
wrangler(['d1', 'migrations', 'apply', 'meu-financeiro', alvo])
wrangler(['d1', 'execute', 'meu-financeiro', alvo, '--yes', '--file', arquivo])

let erros = 0
for (const r of resumo) {
  const d1 = wrangler(['d1', 'execute', 'meu-financeiro', alvo, '--json', '--command',
    `SELECT COUNT(*) AS n, COALESCE(SUM(valor), 0) AS s, MIN(data) AS de, MAX(data) AS ate FROM pluggy_transacoes WHERE conta_id = '${r.id}'`], true)[0]
  // o D1 pode ter transacoes antigas que a Pluggy ja nao devolve: nunca menos que o lido agora
  const ok = d1.n >= r.n
  if (!ok) erros++
  console.log(`  ${ok ? 'ok  ' : 'ERRO'} ${r.dono.padEnd(6)} ${r.tipo.padEnd(6)} Pluggy: ${String(r.n).padStart(5)} transacoes   D1: ${String(d1.n).padStart(5)}   (${String(d1.de).slice(0, 10)} a ${String(d1.ate).slice(0, 10)})${r.faturas ? ` · ${r.faturas} faturas` : ''}`)
}
console.log(erros ? '\nHa diferencas.\n' : '\nHistorico carregado.\n')
process.exit(erros ? 1 : 0)
