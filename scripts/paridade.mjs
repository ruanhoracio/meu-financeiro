// Roda as mesmas consultas que o app faz contra o Supabase e contra a API
// nova (D1) e compara as respostas linha a linha, na mesma ordem.
//
//   node scripts/paridade.mjs [http://127.0.0.1:8787]
//
// As consultas sao escritas uma vez so e executadas nos dois clientes: o
// oficial do Supabase e o de lib/supabase.ts, que e o que o app usa. Exige
// o Worker local no ar (npm run dev:cf) com os dados ja copiados.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { criarCliente } from '../lib/supabase.ts'

const raiz = path.resolve(import.meta.dirname, '..')
const base = process.argv[2] ?? 'http://127.0.0.1:8787'

const lerEnv = arquivo => Object.fromEntries(
  readFileSync(path.join(raiz, arquivo), 'utf8')
    .split('\n').filter(l => l.includes('=') && !l.startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)
const env = { ...lerEnv('.env.local'), ...lerEnv('.dev.vars') }

const antigo = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)

let token = null
const novo = criarCliente({ base, token: () => token })
const login = await novo.auth.entrar('eu', env.SENHA_TESTE_LOCAL)
if (login.erro) {
  console.error('Nao consegui entrar na API local:', login.erro)
  process.exit(1)
}
token = login.token

// ---------------------------------------------------------------- casos
const casos = []
const caso = (nome, consulta, opcoes = {}) => casos.push({ nome, consulta, ...opcoes })

const { data: todos } = await antigo.from('lancamentos').select('mes,ano')
const { data: fre } = await antigo.from('freelas').select('mes,ano')
const meses = [...new Set([...todos, ...fre].map(l => `${l.ano}-${l.mes}`))].map(k => k.split('-').map(Number))
meses.push([2025, 12], [2027, 6]) // meses vazios tambem precisam responder igual

for (const [ano, mes] of meses) {
  const m = `${String(mes).padStart(2, '0')}/${ano}`
  const doMes = c => c.from('lancamentos').select('*').eq('mes', mes).eq('ano', ano)

  caso(`lancamentos ${m} conjunto`, c => doMes(c))
  for (const v of ['eu', 'esposa']) {
    caso(`lancamentos ${m} visao ${v}`, c => doMes(c).or(`dono.eq.${v},dono.eq.conjunto`))
    caso(`lancamentos ${m} valor visao ${v}`, c => c.from('lancamentos').select('valor').eq('mes', mes).eq('ano', ano).or(`dono.eq.${v},dono.eq.conjunto`))
    caso(`cartao ${m} dono ${v}`, c => doMes(c).eq('origem', 'cartao').eq('dono', v))
    caso(`freelas ${m} total ${v}`, c => c.from('freelas').select('valor,recebido').eq('mes', mes).eq('ano', ano).eq('dono', v))
    caso(`renda ${m} ${v}`, c => c.from('rendas').select('valor').eq('dono', v).eq('mes', mes).eq('ano', ano).maybeSingle())
    caso(`renda ${m} ${v} linha inteira`, c => c.from('rendas').select('*').eq('dono', v).eq('mes', mes).eq('ano', ano).maybeSingle())
  }
  caso(`lancamentos ${m} valor`, c => c.from('lancamentos').select('valor').eq('mes', mes).eq('ano', ano))
  caso(`cartao ${m}`, c => doMes(c).eq('origem', 'cartao'))
  caso(`contas ${m} sem cartao`, c => doMes(c).neq('origem', 'cartao'))
  // As tres telas que ordenam por data de criacao. Linhas gravadas no mesmo
  // instante (um extrato importado, um mes duplicado) empatam, e o Postgres
  // nao define a ordem entre empatadas: ela muda conforme o conjunto. O D1
  // usa a ordem de insercao. `empates` compara ignorando so essa parte.
  const recentes = { ascending: false }
  caso(`dashboard ${m}`, c => doMes(c).order('created_at', recentes), { empates: 'created_at' })
  for (const v of ['eu', 'esposa']) {
    caso(`dashboard ${m} visao ${v}`, c => doMes(c).or(`dono.eq.${v},dono.eq.conjunto`).order('created_at', recentes), { empates: 'created_at' })
  }
  caso(`contas ${m}`, c => doMes(c).neq('origem', 'cartao').order('created_at', recentes), { empates: 'created_at' })
  caso(`cartao de credito ${m}`, c => doMes(c).eq('origem', 'cartao').order('created_at', recentes), { empates: 'created_at' })
  caso(`lancamentos ${m} pagos`, c => doMes(c).eq('status', 'pago'))
  caso(`freelas ${m}`, c => c.from('freelas').select('*').eq('mes', mes).eq('ano', ano).order('created_at', { ascending: false }))
  caso(`freelas ${m} recebidos`, c => c.from('freelas').select('valor').eq('recebido', true).eq('mes', mes).eq('ano', ano))
  caso(`freelas ${m} nomes`, c => c.from('freelas').select('nome_servico').eq('mes', mes).eq('ano', ano))
}

// duas categorias com o mesmo nome empatam, como acima
caso('categorias por nome', c => c.from('categorias').select('*').order('nome'), { empates: 'nome' })
caso('categorias id limit 1', c => c.from('categorias').select('id').limit(1))
caso('cofrinhos', c => c.from('cofrinhos').select('*').order('created_at'))
caso('aportes todos', c => c.from('aportes_cofrinhos').select('*').order('data', { ascending: false }))
const { data: cofres } = await antigo.from('cofrinhos').select('id,nome')
for (const k of cofres) {
  caso(`aportes de "${k.nome}"`, c => c.from('aportes_cofrinhos').select('*').eq('cofrinho_id', k.id).order('data', { ascending: false }))
}
caso('ultimo extrato de cartao', c => c.from('lancamentos').select('created_at').eq('origem', 'cartao').order('created_at', { ascending: false }).limit(1).maybeSingle())
for (const v of ['eu', 'esposa']) {
  // avatar_url muda de proposito: a foto saiu do Storage e foi para /api/avatar
  caso(`perfil ${v}`, c => c.from('perfis').select('id, dono, nome, avatar_url, updated_at').eq('dono', v).order('updated_at', { ascending: false }).limit(1).maybeSingle(), { ignorar: ['avatar_url'] })
  caso(`perfil ${v} nome`, c => c.from('perfis').select('nome').eq('dono', v).order('updated_at', { ascending: false }).limit(1).maybeSingle())
}
caso('tabelas inteiras: lancamentos', c => c.from('lancamentos').select('*'))
caso('tabelas inteiras: freelas', c => c.from('freelas').select('*'))
caso('tabelas inteiras: rendas', c => c.from('rendas').select('*'))
caso('tabelas inteiras: categorias', c => c.from('categorias').select('*'))

// erros tambem precisam chegar ao app do mesmo jeito
caso('erro: coluna inexistente', c => c.from('freelas').select('nao_existe').limit(1), { soErro: true })
caso('erro: single sem linha', c => c.from('rendas').select('valor').eq('dono', 'eu').eq('mes', 1).eq('ano', 1999).single(), { soErro: true })
caso('maybeSingle sem linha', c => c.from('rendas').select('valor').eq('dono', 'eu').eq('mes', 1).eq('ano', 1999).maybeSingle())

// ------------------------------------------------------------- execucao
const limpar = (dado, ignorar = []) => {
  const tirar = l => (l && typeof l === 'object' ? Object.fromEntries(Object.entries(l).filter(([k]) => !ignorar.includes(k))) : l)
  return Array.isArray(dado) ? dado.map(tirar) : tirar(dado)
}
const chaves = l => (l && typeof l === 'object' ? Object.keys(l).sort().join(',') : '')

// Reordena por id dentro de cada grupo de linhas com a mesma coluna de empate.
const fixarEmpates = (linhas, coluna) => {
  const saida = []
  for (let i = 0; i < linhas.length; ) {
    let j = i
    while (j < linhas.length && linhas[j][coluna] === linhas[i][coluna]) j++
    saida.push(...linhas.slice(i, j).sort((x, y) => (x.id < y.id ? -1 : 1)))
    i = j
  }
  return saida
}

let iguais = 0, linhasComparadas = 0, soEmpates = 0
const falhas = []
for (const { nome, consulta, ignorar, soErro, empates } of casos) {
  const [a, n] = await Promise.all([consulta(antigo), consulta(novo)])

  if (soErro) {
    if (a.error && n.error && a.error.code === n.error.code && a.data === null && n.data === null) iguais++
    else falhas.push(`${nome}: Supabase ${a.error?.code ?? 'sem erro'} x D1 ${n.error?.code ?? 'sem erro'}`)
    continue
  }
  if (a.error || n.error) {
    falhas.push(`${nome}: erro inesperado — Supabase: ${a.error?.message ?? 'ok'} | D1: ${n.error?.message ?? 'ok'}`)
    continue
  }

  const da = limpar(a.data, ignorar), dn = limpar(n.data, ignorar)
  if (JSON.stringify(da) === JSON.stringify(dn)) {
    iguais++
    linhasComparadas += Array.isArray(da) ? da.length : da ? 1 : 0
    continue
  }

  if (empates && Array.isArray(da) && Array.isArray(dn) &&
      JSON.stringify(fixarEmpates(da, empates)) === JSON.stringify(fixarEmpates(dn, empates))) {
    iguais++
    soEmpates++
    linhasComparadas += da.length
    continue
  }

  // mesmo conteudo em outra ordem? colunas diferentes? valores diferentes?
  const la = Array.isArray(da) ? da : [da], ln = Array.isArray(dn) ? dn : [dn]
  const ordenar = l => [...l].map(x => JSON.stringify(x, Object.keys(x ?? {}).sort())).sort().join('\n')
  let motivo
  if (la.length !== ln.length) motivo = `quantidade diferente (${la.length} x ${ln.length})`
  else if (chaves(la[0]) !== chaves(ln[0])) motivo = `colunas diferentes (${chaves(la[0])} x ${chaves(ln[0])})`
  else if (ordenar(la) === ordenar(ln)) {
    const i = la.findIndex((x, j) => JSON.stringify(x, Object.keys(x).sort()) !== JSON.stringify(ln[j], Object.keys(ln[j]).sort()))
    motivo = i === -1 ? 'mesmas linhas, colunas em outra ordem' : `mesmas linhas, ordem diferente a partir da posicao ${i}`
  } else {
    const i = la.findIndex((x, j) => JSON.stringify(x) !== JSON.stringify(ln[j]))
    motivo = `conteudo diferente na posicao ${i}: ${JSON.stringify(la[i]).slice(0, 160)} x ${JSON.stringify(ln[i]).slice(0, 160)}`
  }
  falhas.push(`${nome}: ${motivo}`)
}

console.log(`\n${casos.length} consultas comparadas · ${iguais} identicas · ${falhas.length} diferentes · ${linhasComparadas} linhas conferidas`)
if (soEmpates) console.log(`(${soEmpates} delas identicas a menos da ordem entre linhas gravadas no mesmo instante)`)
const porMotivo = new Map()
for (const f of falhas) {
  const motivo = f.slice(f.indexOf(': ') + 2).replace(/posicao \d+.*/, 'posicao N')
  porMotivo.set(motivo, [...(porMotivo.get(motivo) ?? []), f])
}
for (const [motivo, lista] of porMotivo) {
  console.log(`\n[${lista.length}x] ${motivo}`)
  lista.slice(0, 4).forEach(f => console.log('   ' + f.slice(0, 420)))
}
process.exit(falhas.length ? 1 : 0)
