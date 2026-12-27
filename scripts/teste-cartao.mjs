// Confere, no Worker LOCAL, que as compras do banco viram lancamentos uma vez so.
//   node scripts/teste-cartao.mjs
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
const raiz = path.resolve(import.meta.dirname, '..'), B = 'http://127.0.0.1:8787'
const env = Object.fromEntries(readFileSync(path.join(raiz, '.dev.vars'), 'utf8').split('\n').filter(l => l.includes('=') && !l.startsWith('#')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
const sql = c => { const s = execFileSync(process.execPath, [path.join(raiz, 'node_modules/.bin/wrangler'), 'd1', 'execute', 'meu-financeiro', '--local', '--json', '--command', c], { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return JSON.parse(s.slice(s.indexOf('[')))[0].results }
const { token } = await fetch(B + '/api/auth/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dono: 'eu', senha: env.SENHA_TESTE_LOCAL }) }).then(r => r.json())
const sincronizar = async () => { sql("DELETE FROM pluggy_estado WHERE chave = 'eu:verificado_em'"); const r = await fetch(B + '/api/banco/verificar', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()); if (r.error || r.data.estado.erro) throw new Error(JSON.stringify(r)) }
const cartao = () => sql("SELECT COUNT(*) n, ROUND(COALESCE(SUM(valor),0),2) s FROM lancamentos WHERE origem='cartao' AND dono='eu' AND ano=2027")[0]
let ok = 0, ruim = 0
const conferir = (t, v, d = '') => { v ? ok++ : ruim++; console.log(`  ${v ? 'ok  ' : 'ERRO'} ${t}${d ? '  (' + d + ')' : ''}`) }

const antigos = "SELECT COUNT(*) n, ROUND(SUM(valor),2) s FROM lancamentos WHERE NOT (origem='cartao' AND dono='eu' AND ano=2027)"
sql("DELETE FROM lancamentos WHERE origem='cartao' AND dono='eu' AND ano=2027"); sql("DELETE FROM pluggy_lancados WHERE dono='eu'")
const antes = sql(antigos)[0]
await sincronizar()
const a = cartao(), banco = sql("SELECT COUNT(*) n, ROUND(SUM(valor),2) s FROM pluggy_transacoes t JOIN pluggy_contas c ON c.id=t.conta_id WHERE c.dono='eu' AND c.tipo='CREDIT' AND t.tipo='DEBIT' AND t.fatura>='2027-01'")[0]
conferir('todas as compras viraram lancamentos, com a mesma soma', a.n === banco.n && a.s === banco.s && a.n > 50, `${a.n} compras, R$ ${a.s}`)
console.log('       por mes:', sql("SELECT mes, COUNT(*) n, ROUND(SUM(valor),2) s FROM lancamentos WHERE origem='cartao' AND dono='eu' AND ano=2027 GROUP BY mes").map(r => `${r.mes}/2027: ${r.n} · R$ ${r.s}`).join(' | '))
console.log('       por categoria:', sql("SELECT COALESCE(c.nome,'(sem)') k, COUNT(*) n FROM lancamentos l LEFT JOIN categorias c ON c.id=l.categoria_id WHERE l.origem='cartao' AND l.dono='eu' AND l.ano=2027 GROUP BY 1 ORDER BY 2 DESC").map(r => `${r.k} ${r.n}`).join(', '))
await sincronizar(); conferir('sincronizar de novo nao duplica', cartao().n === a.n)

const alvo = sql("SELECT transacao_id t, lancamento_id l FROM pluggy_lancados WHERE dono='eu' LIMIT 3")
sql(`DELETE FROM lancamentos WHERE id = '${alvo[0].l}'`); await sincronizar()
conferir('compra apagada no app nao volta', cartao().n === a.n - 1)

// o banco recriou a compra com outro id no fechamento da fatura
sql(`UPDATE lancamentos SET status='pago', categoria_id=NULL WHERE id='${alvo[1].l}'`)
sql(`UPDATE pluggy_transacoes SET id='id-novo-teste' WHERE id='${alvo[1].t}'`); await sincronizar()
const m = sql(`SELECT status, categoria_id FROM lancamentos WHERE id='${alvo[1].l}'`)[0]
conferir('id trocado pelo banco: mesmo lancamento, pago e categoria mantidos', m?.status === 'pago' && m.categoria_id === null && cartao().n === a.n - 1)

const v = sql(`SELECT valor FROM lancamentos WHERE id='${alvo[2].l}'`)[0].valor
sql(`UPDATE pluggy_lancados SET valor = valor + 1 WHERE transacao_id='${alvo[2].t}'`); sql(`UPDATE lancamentos SET valor = valor + 1 WHERE id='${alvo[2].l}'`); await sincronizar()
conferir('correcao de valor do banco chega ao lancamento', sql(`SELECT valor FROM lancamentos WHERE id='${alvo[2].l}'`)[0].valor === v)
const fim = sql(antigos)[0]
conferir('historico intacto', fim.n === antes.n && fim.s === antes.s, `${fim.n} lancamentos, R$ ${fim.s}`)
console.log(`\n${ok} ok · ${ruim} falha(s)`); process.exit(ruim ? 1 : 0)
