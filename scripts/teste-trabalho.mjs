// Confere Pipeline, Entregas, Conteudos e Links contra o Worker LOCAL.
//   node scripts/teste-trabalho.mjs
// Para testar a leitura do Zernio sem falar com ele, suba o Worker com
//   --var ZERNIO_API_KEY:teste --var ZERNIO_BASE_URL:http://127.0.0.1:8799
// Cria itens com "TESTE" no nome e apaga todos no fim.
import { createServer } from 'node:http'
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
for (const t of ['videos', 'entregas_mensais', 'conteudos', 'links']) antes[t] = JSON.stringify(await ler(t))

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

console.log('\nzernio')
const POSTS = [
  { _id: 'teste-z1', content: 'TESTE   post com 🎬 "aspas" e\nquebra ' + 'palavra '.repeat(20), status: 'published', publishedAt: '2031-01-01T01:30:00.000Z', platforms: [{ platform: 'Instagram', platformPostUrl: 'https://instagram.test/p/1' }, 'tiktok'] },
  { id: 'teste-z2', text: '', status: 'scheduled', scheduled_for: '2031-02-10T15:00:00Z', platforms: ['youtube'], postUrl: 'javascript:alert(1)' },
]
let autorizacao, resposta = 200
const site = createServer((q, s) => {
  autorizacao = q.headers.authorization
  if (resposta !== 200) return s.writeHead(resposta).end()
  const segunda = q.url.includes('cursor=')
  s.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(segunda ? { posts: [POSTS[1]] } : { posts: [POSTS[0]], pagination: { nextCursor: 'b' } }))
})
await new Promise(r => site.listen(8799, '127.0.0.1', r))
try {
  const s1 = await rpc('sincronizar_conteudos', {})
  if (s1.error?.code === 'ZERNIO_CHAVE') conferir('sem chave, avisa e nao grava', s1.status === 400)
  else {
    conferir('le as duas paginas', s1.data?.novos === 2 && s1.data.atualizados === 0 && autorizacao === 'Bearer teste', s1)
    const z = async id => (await ler('conteudos', eq('zernio_post_id', id)))[0]
    const p1 = await z('teste-z1'), p2 = await z('teste-z2')
    conferir('publicado vira postado, no dia certo em Brasilia', p1.status === 'postado' && p1.data === '2030-12-31T22:30' && p1.link === 'https://instagram.test/p/1' && p1.canais.join() === 'instagram,tiktok', p1)
    conferir('titulo curto, roteiro inteiro', p1.titulo.length <= 81 && p1.titulo.endsWith('…') && p1.roteiro === POSTS[0].content, p1.titulo)
    conferir('agendado sem texto, link perigoso ignorado', p2.status === 'agendado' && p2.titulo === '(sem texto)' && p2.link === null && p2.roteiro === null, p2)
    await post('/api/db', { tabela: 'conteudos', acao: 'update', valores: { titulo: 'TESTE meu titulo', roteiro: 'meu' }, filtros: [eq('id', p2.id)] })
    POSTS[1].status = 'published'
    const s2 = await rpc('sincronizar_conteudos', {})
    const p2b = await z('teste-z2')
    conferir('de novo: atualiza sem duplicar nem desfazer o que escrevi', s2.data?.novos === 0 && s2.data.atualizados === 2 && p2b.id === p2.id && p2b.status === 'postado' && p2b.titulo === 'TESTE meu titulo' && p2b.roteiro === 'meu', [s2, p2b])
    resposta = 401
    conferir('chave recusada vira aviso, nao derruba a sessao', (await rpc('sincronizar_conteudos', {})).status === 400)
    resposta = 500
    conferir('Zernio fora do ar vira aviso', (await rpc('sincronizar_conteudos', {})).status === 502)
  }
} finally {
  site.close()
  for (const id of ['teste-z1', 'teste-z2']) await apagar('conteudos', eq('zernio_post_id', id))
}

console.log('\nno fim')
for (const t of Object.keys(antes)) conferir(`${t}: tudo como estava`, JSON.stringify(await ler(t)) === antes[t])
console.log(`\n${ok} ok · ${falhou} falha(s)`)
process.exit(falhou ? 1 : 0)
