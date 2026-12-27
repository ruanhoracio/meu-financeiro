// Confere Pipeline, Entregas e Links contra o Worker LOCAL.
//   node scripts/teste-trabalho.mjs
// Cria itens com "TESTE" no nome e apaga todos no fim.
import { readFileSync } from 'node:fs'
import path from 'node:path'

const B = 'http://127.0.0.1:8787'
const env = Object.fromEntries(readFileSync(path.resolve(import.meta.dirname, '../.dev.vars'), 'utf8').split('\n')
  .filter(l => l.includes('=') && !l.startsWith('#')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
let token
const post = async (rota, corpo) => {
  const r = await fetch(B + rota, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(corpo) })
  return { status: r.status, ...(await r.json()) }
}
token = (await post('/api/auth/entrar', { dono: 'eu', senha: env.SENHA_TESTE_LOCAL })).token
const rpc = (nome, a) => post(`/api/rpc/${nome}`, a)
const eq = (col, val) => ({ col, op: 'eq', val })
const ler = async (tabela, ...filtros) => (await post('/api/db', { tabela, acao: 'select', filtros })).data
const apagar = (tabela, ...filtros) => post('/api/db', { tabela, acao: 'delete', filtros })

let ok = 0, falhou = 0
const conferir = (t, v, d = '') => { v ? ok++ : falhou++; console.log(`  ${v ? 'ok  ' : 'ERRO'} ${t}${v ? '' : ' -> ' + JSON.stringify(d)}`) }

const antes = {}
for (const t of ['videos', 'entregas_mensais', 'links']) antes[t] = JSON.stringify(await ler(t))

console.log('\nvideo e entrega')
const v = (await rpc('salvar_video', { titulo: 'TESTE video', formato: 'vsl' })).data
const daEntrega = () => ler('entregas_mensais', eq('video_id', v.id))
try {
  conferir('nasce em briefing, sem entrega', v.estagio === 'briefing' && !v.entregue_em && (await daEntrega()).length === 0, v)
  const [a, m] = new Date(Date.now() - 3 * 3_600_000).toISOString().split('-').map(Number)
  let r = (await rpc('salvar_video', { id: v.id, estagio: 'entregue' })).data
  let e = await daEntrega()
  conferir('enviado entra nas entregas do mes, feita', !!r.entregue_em && e.length === 1 && e[0].concluido === true && e[0].mes === m && e[0].ano === a && e[0].formato === 'vsl', e)
  await post('/api/db', { tabela: 'entregas_mensais', acao: 'update', valores: { mes: 3 }, filtros: [eq('id', e[0].id)] })
  r = (await rpc('salvar_video', { id: v.id, titulo: 'TESTE novo nome', estagio: 'entregue' })).data
  const e2 = await daEntrega()
  conferir('editar enviado atualiza a mesma entrega e respeita o mes', e2.length === 1 && e2[0].id === e[0].id && e2[0].titulo === 'TESTE novo nome' && e2[0].mes === 3, e2)
  await rpc('salvar_entrega', { id: e[0].id, titulo: 'TESTE pela entrega', formato: 'reels' })
  const [vv] = await ler('videos', eq('id', v.id))
  conferir('editar a entrega muda o video', vv.titulo === 'TESTE pela entrega' && vv.formato === 'reels' && vv.estagio === 'entregue', vv)
  const semLink = await rpc('salvar_video', { titulo: 'TESTE antigo' })
  await post('/api/db', { tabela: 'videos', acao: 'update', valores: { estagio: 'entregue' }, filtros: [eq('id', semLink.data.id)] })
  await rpc('salvar_video', { id: semLink.data.id, titulo: 'TESTE antigo 2' })
  conferir('editar video antigo sem entrega nao cria uma', (await ler('entregas_mensais', eq('video_id', semLink.data.id))).length === 0)
  await apagar('videos', eq('id', semLink.data.id))
  r = (await rpc('salvar_video', { id: v.id, estagio: 'revisao' })).data
  conferir('voltou para edicao: a entrega sai', r.entregue_em === null && (await daEntrega()).length === 0, r)
  await rpc('salvar_video', { id: v.id, estagio: 'entregue' })
  const [ultima] = await daEntrega()
  await apagar('videos', eq('id', v.id))
  const [ficou] = await ler('entregas_mensais', eq('id', ultima.id))
  conferir('apagar o video mantem a entrega do mes', ficou && ficou.video_id === null, ficou)
  await apagar('entregas_mensais', eq('id', ultima.id))
  conferir('titulo vazio e recusado', (await rpc('salvar_video', { titulo: '  ' })).status === 400)
  conferir('etapa inventada e recusada', (await rpc('salvar_video', { titulo: 'TESTE x', estagio: 'voando' })).status === 400)
  conferir('video que nao existe: 404', (await rpc('salvar_video', { id: 'nao-existe', titulo: 'x' })).status === 404)
} finally {
  await apagar('entregas_mensais', eq('video_id', v.id))
  await apagar('videos', eq('id', v.id))
}

console.log('\nlinks')
for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'nada']) {
  const r = await rpc('info_link', { url })
  conferir(`nao busca "${url}"`, r.status === 200 && r.data.titulo === '', r)
}

console.log('\nno fim')
for (const t of Object.keys(antes)) conferir(`${t}: tudo como estava`, JSON.stringify(await ler(t)) === antes[t])
console.log(`\n${ok} ok · ${falhou} falha(s)`)
process.exit(falhou ? 1 : 0)
