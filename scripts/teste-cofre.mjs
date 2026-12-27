// Confere o Cofre contra o Worker LOCAL.  node scripts/teste-cofre.mjs
// Usa dados inventados e devolve o cofre local exatamente como estava.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { chaveConfere, cifrar, criarVerificador, decifrar, derivarChave, gerarSalt, gerarSenha } from '../lib/cofre.ts'

const B = 'http://127.0.0.1:8787'
const env = Object.fromEntries(readFileSync(path.resolve(import.meta.dirname, '../.dev.vars'), 'utf8').split('\n')
  .filter(l => l.includes('=') && !l.startsWith('#')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
let token
const post = async (rota, corpo) => {
  const r = await fetch(B + rota, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(corpo) })
  return { status: r.status, ...(await r.json()) }
}
const rpc = (nome, a = {}) => post(`/api/rpc/${nome}`, a)
let ok = 0, falhou = 0
const conferir = (t, v, d = '') => { v ? ok++ : falhou++; console.log(`  ${v ? 'ok  ' : 'ERRO'} ${t}${v ? '' : ' -> ' + JSON.stringify(d)}`) }

console.log('\ncifra')
const sal = gerarSalt()
const chave = await derivarChave('senha de teste', sal)
const segredo = { usuario: 'joão@x.test', senha: 'ç🔑"\'', notas: 'a\nb' }
const c1 = await cifrar(chave, segredo)
conferir('vai e volta igual, com acento e emoji', JSON.stringify(await decifrar(chave, c1)) === JSON.stringify(segredo))
conferir('cifrar de novo da outro texto', c1 !== await cifrar(chave, segredo))
conferir('senha errada nao abre', await decifrar(await derivarChave('outra', sal), c1) === null)
conferir('texto adulterado nao abre', await decifrar(chave, (c1[20] === 'A' ? 'B' : 'A') + c1.slice(1)) === null)
conferir('a chave nao pode ser exportada', chave.extractable === false)
conferir('verificador so confere com a senha certa', await chaveConfere(chave, await criarVerificador(chave)) && !await chaveConfere(await derivarChave('outra', sal), await criarVerificador(chave)))
conferir('senha gerada: 18 caracteres, nunca igual', gerarSenha().length === 18 && gerarSenha() !== gerarSenha())

console.log('\nservidor')
conferir('sem login nao abre', (await rpc('abrir_cofre')).status === 401)
token = (await post('/api/auth/entrar', { dono: 'eu', senha: env.SENHA_TESTE_LOCAL })).token
const antes = (await rpc('abrir_cofre')).data
const ler = async () => (await rpc('abrir_cofre')).data
const teste = async () => (await ler()).itens.find(i => i.nome.startsWith('TESTE'))
const base = { nome: 'TESTE login', categoria: 'Site', cifra: c1, salt: antes.salt }
try {
  conferir('guarda', (await rpc('salvar_cofre', base)).status === 200 && (await teste())?.cifra === c1)
  const i = await teste()
  conferir('edita', (await rpc('salvar_cofre', { ...base, id: i.id, nome: 'TESTE novo' })).status === 200 && (await teste()).nome === 'TESTE novo')
  await rpc('favoritar_cofre', { id: i.id, favorito: true })
  conferir('favorita', (await teste()).favorito === true)
  for (const [t, d] of [['sem nome', { nome: ' ' }], ['texto aberto', { cifra: 'minha senha aberta aqui, sem cifra' }], ['grande demais', { cifra: 'A'.repeat(40_000) }]]) {
    conferir(`recusa ${t}`, (await rpc('salvar_cofre', { ...base, ...d })).status === 400)
  }
  conferir('recusa item cifrado com senha ja trocada', (await rpc('salvar_cofre', { ...base, salt: sal })).status === 409)
  conferir('nao cria item com id que nao existe', (await rpc('salvar_cofre', { ...base, id: 'nao-existe' })).status === 409)

  const agora = await ler()
  const novo = { salt_atual: agora.salt, salt: sal, verificador: await criarVerificador(chave), itens: agora.itens.map(x => ({ id: x.id, atualizado_em: x.atualizado_em, cifra: c1 })) }
  const igual = async () => JSON.stringify(await ler()) === JSON.stringify(agora)
  conferir('troca faltando um item: nada muda', (await rpc('trocar_senha_cofre', { ...novo, itens: novo.itens.slice(1) })).status === 409 && await igual())
  conferir('troca com item desatualizado: nada muda', (await rpc('trocar_senha_cofre', { ...novo, itens: novo.itens.map((x, n) => (n ? x : { ...x, atualizado_em: 'velho' })) })).status === 409 && await igual())
  conferir('troca com item repetido: nada muda', novo.itens.length < 2 || ((await rpc('trocar_senha_cofre', { ...novo, itens: [novo.itens[0], ...novo.itens.slice(0, -1)] })).status === 409 && await igual()))
  conferir('troca partindo de outra senha: nada muda', (await rpc('trocar_senha_cofre', { ...novo, salt_atual: 'x' })).status === 409 && await igual())
  conferir('troca certa muda tudo junto', (await rpc('trocar_senha_cofre', novo)).status === 200 && (await ler()).salt === sal && (await ler()).itens.every(x => x.cifra === c1))
  await rpc('trocar_senha_cofre', { salt_atual: sal, salt: agora.salt, verificador: agora.verificador, itens: agora.itens })
  conferir('e da para voltar', await igual())
} finally {
  const i = await teste()
  if (i) await rpc('excluir_cofre', { id: i.id })
}
conferir('no fim, o cofre esta como antes', JSON.stringify(await ler()) === JSON.stringify(antes))
console.log(`\n${ok} ok · ${falhou} falha(s)`)
process.exit(falhou ? 1 : 0)
