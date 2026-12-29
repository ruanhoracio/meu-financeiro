// Confere as protecoes de login e dos dados do banco contra o Worker LOCAL.
//   node scripts/teste-seguranca.mjs
// Usa o perfil "esposa" do banco D1 local e o apaga de `credenciais` no fim.
import { execFileSync } from 'node:child_process'
import { createHmac, pbkdf2Sync, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const raiz = path.resolve(import.meta.dirname, '..')
const B = 'http://127.0.0.1:8787'
const env = Object.fromEntries(readFileSync(path.join(raiz, '.dev.vars'), 'utf8').split('\n')
  .filter(l => l.includes('=') && !l.startsWith('#')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
const sql = c => execFileSync(process.execPath, [path.join(raiz, 'node_modules/.bin/wrangler'), 'd1', 'execute', 'meu-financeiro', '--local', '--command', c], { cwd: raiz, stdio: 'pipe' })
const req = async (rota, { token, corpo, metodo } = {}) => {
  const r = await fetch(B + rota, { method: metodo ?? (corpo ? 'POST' : 'GET'), headers: { ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, c: await r.json().catch(() => null), h: r.headers }
}
const entrar = (dono, senha) => req('/api/auth/entrar', { corpo: { dono, senha } })
const forjar = dados => { const c = Buffer.from(JSON.stringify(dados)).toString('base64url'); return `v1.${c}.${createHmac('sha256', env.SESSAO_SEGREDO).update(c).digest('base64url')}` }

let ok = 0, falhou = 0
const conferir = (t, v, d = '') => { v ? ok++ : falhou++; console.log(`  ${v ? 'ok  ' : 'ERRO'} ${t}${v ? '' : ' -> ' + d}`) }

sql("DELETE FROM credenciais WHERE dono = 'esposa'")
try {
  console.log('\nsenha forte')
  for (const s of ['1234', '12345678', 'somenteletras']) conferir(`primeiro acesso recusa "${s}"`, (await entrar('esposa', s)).status === 400)
  const criada = await entrar('esposa', 'teste-local-9')
  conferir('aceita senha forte', criada.status === 200 && !criada.c.senhaFraca)

  console.log('\nisolamento entre perfis')
  const eu = (await entrar('eu', env.SENHA_TESTE_LOCAL)).c.token
  const banco = await req('/api/banco', { token: eu })
  conferir('Ruan ve o proprio banco', banco.status === 200 && banco.c.data.contas.length === 2, banco.status)
  const dela = await req('/api/banco', { token: criada.c.token })
  // cada um tem o proprio banco: ninguem pode ver o do outro, nem pedindo pelo id
  const ids = r => (r.c?.data?.contas ?? []).map(c => c.id)
  const so = (r, dono) => r.status === 200 && ids(r).length > 0 && r.c.data.contas.every(c => c.dono === dono)
  conferir('Ruan recebe so contas dele', so(banco, 'eu'), ids(banco).length)
  conferir('Karol recebe so contas dela', so(dela, 'esposa'), dela.status)
  conferir('caixinhas: cada um so as suas', dela.c.data.investimentos?.length > 0 && so({ ...dela, c: { data: { contas: dela.c.data.investimentos } } }, 'esposa') && so({ ...banco, c: { data: { contas: banco.c.data.investimentos } } }, 'eu'), `${banco.c.data.investimentos?.length} / ${dela.c.data.investimentos?.length}`)
  conferir('nenhuma compra ou fatura cruzada', [...dela.c.data.cartao, ...dela.c.data.faturas].every(x => ids(dela).includes(x.conta_id)) && [...banco.c.data.cartao, ...banco.c.data.faturas].every(x => ids(banco).includes(x.conta_id)))
  const espiar = async (conta, token) => { const r = await req(`/api/banco/transacoes?mes=2026-12&conta=${conta}`, { token }); return r.status === 200 ? r.c.data.transacoes.length : -1 }
  for (const [quem, meu, dele, token] of [['Karol', dela, banco, criada.c.token], ['Ruan', banco, dela, eu]]) {
    let proprias = 0, alheias = 0
    for (const c of ids(meu)) proprias += await espiar(c, token)
    for (const c of ids(dele)) alheias += await espiar(c, token)
    conferir(`${quem} le as proprias e nao le as do outro pelo id`, proprias > 0 && alheias === 0, `${proprias} / ${alheias}`)
  }
  conferir('sem login, banco fechado', (await req('/api/banco')).status === 401)
  for (const t of ['pluggy_contas', 'pluggy_transacoes', 'pluggy_investimentos', 'pluggy_estado', 'credenciais', 'cofre_chave', 'cofre_itens']) {
    conferir(`tabela ${t} fechada na API generica`, (await req('/api/db', { token: eu, corpo: { tabela: t, acao: 'select' } })).status === 404)
  }

  console.log('\nareas so do Ruan')
  for (const tabela of ['projetos', 'tarefas', 'eventos', 'notas', 'videos', 'entregas_mensais', 'links']) {
    const pedir = (token, extra) => req('/api/db', { token, corpo: { tabela, ...extra } })
    const id = `teste-${tabela}`
    const linha = { projetos: { nome: 'x' }, tarefas: { titulo: 'x' }, eventos: { titulo: 'x', inicio: '2031-06-01T10:00' }, notas: { conteudo: 'x' }, videos: { titulo: 'x' }, entregas_mensais: { titulo: 'x', mes: 6, ano: 2031 }, links: { url: 'https://x.test' } }[tabela]
    const filtros = [{ col: 'id', op: 'eq', val: id }]
    const criou = await pedir(eu, { acao: 'insert', valores: { id, ...linha } })
    const dela = [
      await pedir(criada.c.token, { acao: 'select' }),
      await pedir(criada.c.token, { acao: 'insert', valores: { id: id + '-k', ...linha } }),
      await pedir(criada.c.token, { acao: 'upsert', valores: { id, ...linha }, conflito: 'id' }),
      await pedir(criada.c.token, { acao: 'update', valores: linha, filtros }),
      await pedir(criada.c.token, { acao: 'delete', filtros }),
    ]
    conferir(`${tabela}: Karol nao le, cria, muda nem apaga`, criou.status === 200 && dela.every(r => r.status === 404 && r.c.data === null), dela.map(r => r.status).join(' '))
    const ficou = await pedir(eu, { acao: 'select', filtros })
    conferir(`${tabela}: a linha do Ruan segue la`, ficou.c.data?.length === 1)
    await pedir(eu, { acao: 'delete', filtros })
  }
  for (const rpc of ['salvar_video', 'salvar_entrega', 'info_link', 'abrir_cofre', 'salvar_cofre', 'favoritar_cofre', 'excluir_cofre', 'trocar_senha_cofre']) {
    const r = await req(`/api/rpc/${rpc}`, { token: criada.c.token, corpo: { titulo: 'x', mes: 6, ano: 2031, url: 'https://x.test' } })
    conferir(`${rpc}: nao existe para a Karol`, r.status === 404 && r.c.data === null, String(r.status))
  }
  conferir('nome herdado do JavaScript nao vira tabela', (await req('/api/db', { token: eu, corpo: { tabela: 'constructor', acao: 'select' } })).status === 404)

  console.log('\nsessao')
  const agora = Date.now(), dia = 86_400_000
  sql("UPDATE credenciais SET atualizado_em = '2026-01-01T00:00:00.000+00:00' WHERE dono = 'esposa'")
  const antiga = forjar({ dono: 'esposa', iat: agora - 25 * 3_600_000, f: true, exp: agora + dia })
  conferir('senha digitada ha mais de 24 h: app abre', (await req('/api/db', { token: antiga, corpo: { tabela: 'rendas', acao: 'select', limite: 1 } })).status === 200)
  conferir('...mas o banco pede a senha de novo', (await req('/api/banco', { token: antiga })).c?.error?.code === 'REAUTH')
  conferir('sessao vencida e recusada', (await req('/api/db', { token: forjar({ dono: 'esposa', iat: agora - 31 * dia, f: true, exp: agora - dia }), corpo: { tabela: 'rendas', acao: 'select' } })).status === 401)
  conferir('token do formato antigo e recusado', (await req('/api/db', { token: forjar({ dono: 'esposa', exp: agora + 300 * dia }), corpo: { tabela: 'rendas', acao: 'select' } })).status === 401)

  console.log('\nsenha fraca criada antes da regra')
  const sal = randomBytes(16)
  sql(`UPDATE credenciais SET sal = '${sal.toString('base64url')}', hash = '${pbkdf2Sync('1234', sal, 100_000, 32, 'sha256').toString('base64url')}' WHERE dono = 'esposa'`)
  const fraca = await entrar('esposa', '1234')
  conferir('entra, marcada como fraca', fraca.status === 200 && fraca.c.senhaFraca === true)
  conferir('banco fechado ate trocar', (await req('/api/banco', { token: fraca.c.token })).c?.error?.code === 'SENHA_FRACA')
  const troca = await req('/api/auth/senha', { token: fraca.c.token, corpo: { nova: 'teste-local-8' } })
  conferir('troca libera (token novo)', troca.status === 200 && (await req('/api/banco', { token: troca.c.token })).status === 200)
  conferir('sessao de antes da troca cai', (await req('/api/banco', { token: fraca.c.token })).status === 401)

  console.log('\nbloqueio progressivo')
  for (const minutos of [5, 15, 60]) {
    let r; for (let i = 0; i < 5; i++) r = await entrar('esposa', 'errada-000')
    conferir(`5 erros bloqueiam por ${minutos} min`, r.status === 429 && r.c.error.message.includes(`${minutos} min`), r.c?.error?.message)
    conferir('senha certa tambem espera', (await entrar('esposa', 'teste-local-8')).status === 429)
    sql("UPDATE credenciais SET bloqueado_ate = NULL WHERE dono = 'esposa'")
  }

  console.log('\ncabecalhos')
  const h = (await fetch(B + '/login')).headers
  for (const n of ['content-security-policy', 'x-frame-options', 'strict-transport-security', 'x-content-type-options']) conferir(n, !!h.get(n))
} finally {
  sql("DELETE FROM credenciais WHERE dono = 'esposa'")
}
console.log(`\n${ok} ok · ${falhou} falha(s)`)
process.exit(falhou ? 1 : 0)
