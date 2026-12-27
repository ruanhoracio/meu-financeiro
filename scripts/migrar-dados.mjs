// Copia todos os dados do Supabase para o D1 e confere o resultado.
//
//   node scripts/migrar-dados.mjs --local     banco D1 local (wrangler dev)
//   node scripts/migrar-dados.mjs --remote    banco D1 de producao
//
// O Supabase so e lido, nunca alterado. No D1, as tabelas de dados sao
// esvaziadas e recarregadas; as senhas (tabela credenciais) nao sao tocadas.
// Como isso apaga o que estiver no D1, rodar contra um banco de producao
// que ja tem lancamentos exige --sobrescrever.
//
// Cada execucao guarda uma copia do que leu em backups/supabase-<data>/.

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const raiz = path.resolve(import.meta.dirname, '..')
const alvo = process.argv.includes('--remote') ? '--remote' : process.argv.includes('--local') ? '--local' : null
if (!alvo) {
  console.error('Informe --local ou --remote.')
  process.exit(1)
}
const sobrescrever = process.argv.includes('--sobrescrever')

const env = Object.fromEntries(
  readFileSync(path.join(raiz, '.env.local'), 'utf8')
    .split('\n').filter(l => l.includes('=') && !l.startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]),
)
const SB_URL = env.NEXT_PUBLIC_SUPABASE_URL
const SB_KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY

// Ordem de carga respeita as chaves estrangeiras.
const TABELAS = ['perfis', 'categorias', 'lancamentos', 'rendas', 'cofrinhos', 'aportes_cofrinhos', 'freelas']
const BOOLEANAS = new Set(['concluido', 'recebido'])
const JSONS = new Set(['keywords'])
const COM_VALOR = ['lancamentos', 'rendas', 'aportes_cofrinhos', 'freelas']

function wrangler(args, { json = false } = {}) {
  const saida = execFileSync(process.execPath, [path.join(raiz, 'node_modules/.bin/wrangler'), ...args], {
    cwd: raiz,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      // login da Cloudflare isolado deste projeto (ver "cf" no package.json)
      XDG_CONFIG_HOME: path.join(homedir(), '.config/meu-financeiro-cf'),
      WRANGLER_HIDE_BANNER: 'true',
      WRANGLER_SEND_METRICS: 'false',
      CI: 'true',
    },
  })
  return json ? JSON.parse(saida.slice(saida.indexOf('['))) : saida
}

function consultarD1(sql) {
  return wrangler(['d1', 'execute', 'meu-financeiro', alvo, '--json', '--command', sql], { json: true })[0].results
}

// Le a tabela inteira na ordem fisica do Postgres (sem ORDER BY): e a
// ordem em que as telas sem ordenacao explicita mostram as linhas, e que
// o D1 reproduz pela ordem de insercao.
async function lerTabela(tabela) {
  const linhas = []
  for (let inicio = 0; ; inicio += 1000) {
    const res = await fetch(`${SB_URL}/rest/v1/${tabela}?select=*`, {
      headers: {
        apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, Prefer: 'count=exact',
        'Range-Unit': 'items', Range: `${inicio}-${inicio + 999}`,
      },
    })
    if (!res.ok) throw new Error(`Supabase respondeu ${res.status} ao ler ${tabela}`)
    const total = Number(res.headers.get('content-range').split('/')[1])
    const lote = await res.json()
    linhas.push(...lote)
    if (linhas.length >= total || lote.length === 0) {
      if (linhas.length !== total) throw new Error(`${tabela}: li ${linhas.length} de ${total}`)
      if (new Set(linhas.map(l => l.id)).size !== total) throw new Error(`${tabela}: ids repetidos na leitura`)
      return linhas
    }
  }
}

function literal(coluna, valor) {
  if (valor === null || valor === undefined) return 'NULL'
  if (BOOLEANAS.has(coluna)) return valor ? '1' : '0'
  if (JSONS.has(coluna)) return `'${JSON.stringify(valor).replaceAll("'", "''")}'`
  if (typeof valor === 'number') return String(valor)
  return `'${String(valor).replaceAll("'", "''")}'`
}

const soma = linhas => Math.round(linhas.reduce((s, l) => s + Number(l.valor), 0) * 100) / 100

// ---------------------------------------------------------------- leitura
console.log(`\n1. Lendo o Supabase (${SB_URL})`)
const dados = {}
for (const t of TABELAS) {
  dados[t] = await lerTabela(t)
  console.log(`   ${t.padEnd(18)} ${String(dados[t].length).padStart(4)} linhas`)
}

const carimbo = new Date().toISOString().slice(0, 19).replaceAll(':', '-')
const pasta = path.join(raiz, 'backups', `supabase-${carimbo}`)
mkdirSync(pasta, { recursive: true })
for (const t of TABELAS) writeFileSync(path.join(pasta, `${t}.json`), JSON.stringify(dados[t], null, 1))
console.log(`   copia salva em ${path.relative(raiz, pasta)}/`)

// Fotos de perfil: saem do Storage do Supabase e vao para a tabela avatares.
const fotos = []
for (const perfil of dados.perfis) {
  if (!perfil.avatar_url?.startsWith('http')) continue
  const res = await fetch(perfil.avatar_url)
  if (!res.ok) {
    console.log(`   foto de ${perfil.dono}: nao consegui baixar (${res.status}), mantendo o endereco antigo`)
    continue
  }
  const bytes = Buffer.from(await res.arrayBuffer())
  writeFileSync(path.join(pasta, `avatar-${perfil.dono}`), bytes)
  const versao = perfil.avatar_url.match(/-(\d+)\.\w+$/)?.[1] ?? String(Date.now())
  fotos.push({ dono: perfil.dono, tipo: res.headers.get('content-type') ?? 'image/jpeg', bytes, versao })
  console.log(`   foto de ${perfil.dono}: ${(bytes.length / 1024).toFixed(0)} KB`)
}

// ------------------------------------------------------------------ carga
console.log(`\n2. Preparando o D1 (${alvo})`)
wrangler(['d1', 'migrations', 'apply', 'meu-financeiro', alvo])
const jaTem = consultarD1('SELECT COUNT(*) AS n FROM lancamentos')[0].n
if (alvo === '--remote' && jaTem > 0 && !sobrescrever) {
  console.error(`   O D1 de producao ja tem ${jaTem} lancamentos. Rodar de novo apagaria o que foi lancado la.`)
  console.error('   Se e isso mesmo que voce quer, repita com --sobrescrever.')
  process.exit(1)
}

const sql = ['PRAGMA defer_foreign_keys = true;']
for (const t of [...TABELAS].reverse()) sql.push(`DELETE FROM ${t};`)
sql.push('DELETE FROM avatares;')
for (const t of TABELAS) {
  for (const linha of dados[t]) {
    const colunas = Object.keys(linha)
    const valores = colunas.map(c => {
      const foto = t === 'perfis' && c === 'avatar_url' && fotos.find(f => f.dono === linha.dono)
      return foto ? `'/api/avatar/${foto.dono}?v=${foto.versao}'` : literal(c, linha[c])
    })
    sql.push(`INSERT INTO ${t} (${colunas.join(', ')}) VALUES (${valores.join(', ')});`)
  }
}
// O gatilho de aportes somou no saldo durante a carga: volta ao valor exato de origem.
for (const c of dados.cofrinhos) sql.push(`UPDATE cofrinhos SET valor_atual = ${c.valor_atual} WHERE id = '${c.id}';`)
// O D1 limita o tamanho de cada comando (100 KB), entao a foto entra em
// pedacos de texto hexadecimal e so no fim vira BLOB com unhex().
// (Concatenar BLOBs direto com || nao serve: o SQLite converte para texto
// e corta a imagem no primeiro byte nulo.)
const PEDACO = 30_000
sql.push('DROP TABLE IF EXISTS _carga_foto;', 'CREATE TABLE _carga_foto (dono TEXT PRIMARY KEY, tipo TEXT, hex TEXT);')
for (const f of fotos) {
  for (let i = 0; i < f.bytes.length; i += PEDACO) {
    const hex = f.bytes.subarray(i, i + PEDACO).toString('hex')
    sql.push(i === 0
      ? `INSERT INTO _carga_foto (dono, tipo, hex) VALUES ('${f.dono}', '${f.tipo}', '${hex}');`
      : `UPDATE _carga_foto SET hex = hex || '${hex}' WHERE dono = '${f.dono}';`)
  }
}
sql.push(
  `INSERT INTO avatares (dono, tipo, dados, atualizado_em) SELECT dono, tipo, unhex(hex), '${new Date().toISOString().replace('Z', '+00:00')}' FROM _carga_foto;`,
  'DROP TABLE _carga_foto;',
)
const arquivoSql = path.join(pasta, 'carga.sql')
writeFileSync(arquivoSql, sql.join('\n') + '\n')
wrangler(['d1', 'execute', 'meu-financeiro', alvo, '--yes', '--file', arquivoSql])
console.log(`   ${sql.length} comandos aplicados`)

// ------------------------------------------------------------ conferencia
console.log('\n3. Conferindo D1 contra o Supabase')
let erros = 0
const conferir = (rotulo, origem, destino) => {
  const ok = origem === destino
  if (!ok) erros++
  console.log(`   ${ok ? 'ok  ' : 'ERRO'} ${rotulo.padEnd(34)} Supabase: ${String(origem).padStart(12)}   D1: ${String(destino).padStart(12)}`)
}

for (const t of TABELAS) {
  conferir(`${t}: linhas`, dados[t].length, consultarD1(`SELECT COUNT(*) AS n FROM ${t}`)[0].n)
}
for (const t of COM_VALOR) {
  conferir(`${t}: soma de valor`, soma(dados[t]), Math.round(consultarD1(`SELECT COALESCE(SUM(valor), 0) AS s FROM ${t}`)[0].s * 100) / 100)
}

// lancamentos mes a mes: e o numero que aparece no dashboard
const porMes = new Map()
for (const l of dados.lancamentos) {
  const k = `${l.ano}-${String(l.mes).padStart(2, '0')}`
  porMes.set(k, [...(porMes.get(k) ?? []), l])
}
const d1Mes = new Map(
  consultarD1('SELECT ano, mes, COUNT(*) AS n, SUM(valor) AS s FROM lancamentos GROUP BY ano, mes')
    .map(r => [`${r.ano}-${String(r.mes).padStart(2, '0')}`, `${r.n} / ${(Math.round(r.s * 100) / 100).toFixed(2)}`]),
)
for (const k of [...porMes.keys()].sort()) {
  conferir(`lancamentos ${k}: qtd / total`, `${porMes.get(k).length} / ${soma(porMes.get(k)).toFixed(2)}`, d1Mes.get(k) ?? 'ausente')
}
for (const c of dados.cofrinhos) {
  conferir(`cofrinho "${c.nome}": saldo`, Number(c.valor_atual), consultarD1(`SELECT valor_atual AS v FROM cofrinhos WHERE id = '${c.id}'`)[0].v)
}
conferir('fotos de perfil', fotos.length, consultarD1('SELECT COUNT(*) AS n FROM avatares')[0].n)
for (const f of fotos) {
  const r = consultarD1(`SELECT typeof(dados) AS t, length(dados) AS n, hex(substr(dados, 1, 16)) AS ini, hex(substr(dados, -16)) AS fim FROM avatares WHERE dono = '${f.dono}'`)[0]
  const hex = b => b.toString('hex').toUpperCase()
  conferir(`foto de ${f.dono}: bytes`, `blob ${f.bytes.length}`, `${r.t} ${r.n}`)
  conferir(`foto de ${f.dono}: inicio e fim`, hex(f.bytes.subarray(0, 16)).slice(0, 8) + '..' + hex(f.bytes.subarray(-16)).slice(-8), r.ini.slice(0, 8) + '..' + r.fim.slice(-8))
}

console.log(erros === 0 ? '\nTudo confere.\n' : `\n${erros} diferenca(s) encontrada(s).\n`)
process.exit(erros === 0 ? 0 : 1)
