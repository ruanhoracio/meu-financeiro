// Exercita no banco D1 LOCAL todas as formas de escrita que o app usa,
// pelo mesmo cliente das telas (lib/supabase.ts), e confere o efeito.
//
//   node scripts/teste-escrita.mjs [http://127.0.0.1:8787]
//
// Cria e apaga registros de teste. Recusa rodar fora de localhost.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { criarCliente } from '../lib/supabase.ts'

const base = process.argv[2] ?? 'http://127.0.0.1:8787'
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(base + '/')) {
  console.error('Este teste grava e apaga dados: so roda contra o Worker local.')
  process.exit(1)
}
const env = Object.fromEntries(
  readFileSync(path.resolve(import.meta.dirname, '../.dev.vars'), 'utf8')
    .split('\n').filter(l => l.includes('=') && !l.startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)

let token = null
const db = criarCliente({ base, token: () => token })
const login = await db.auth.entrar('eu', env.SENHA_TESTE_LOCAL)
if (login.erro) { console.error('login falhou:', login.erro); process.exit(1) }
token = login.token

let ok = 0
const falhas = []
const conferir = (rotulo, condicao, detalhe = '') => {
  if (condicao) ok++
  else falhas.push(`${rotulo} ${detalhe}`)
  console.log(`  ${condicao ? 'ok  ' : 'ERRO'} ${rotulo}${condicao ? '' : ' → ' + detalhe}`)
}
const semErro = (rotulo, r) => conferir(rotulo, !r.error, JSON.stringify(r.error))

const MES = 6, ANO = 2031 // mes sem dados reais
const uid = login.usuario.id

console.log('\nlancamentos')
{
  const lote = [1, 2, 3].map(i => ({
    user_id: uid, dono: 'eu', mes: MES, ano: ANO, categoria_id: null, descricao: `Compra teste ${i}`,
    valor: 10.005 * i, tipo: 'parcela_unica', status: 'aguardando', origem: 'cartao', data_vencimento: null,
  }))
  const ins = await db.from('lancamentos').insert(lote)
  semErro('insert em lote', ins)
  conferir('insert sem select devolve data null', ins.data === null)

  const { data: lidos } = await db.from('lancamentos').select('*').eq('mes', MES).eq('ano', ANO).order('created_at', { ascending: false })
  conferir('3 linhas gravadas', lidos?.length === 3, String(lidos?.length))
  conferir('id gerado (uuid)', /^[0-9a-f-]{36}$/.test(lidos?.[0]?.id ?? ''))
  conferir('created_at gerado', !Number.isNaN(Date.parse(lidos?.[0]?.created_at)))
  conferir('ordem de insercao preservada', lidos?.map(l => l.descricao).join() === 'Compra teste 1,Compra teste 2,Compra teste 3')
  conferir('valor arredondado a 2 casas (10.005 → 10.01)', lidos?.[0]?.valor === 10.01, String(lidos?.[0]?.valor))
  conferir('padroes aplicados', lidos?.[0]?.parcela_atual === null && lidos?.[0]?.origem === 'cartao')

  const um = await db.from('lancamentos').insert({ user_id: uid, dono: 'conjunto', mes: MES, ano: ANO, descricao: 'Manual', valor: 50 }).select().single()
  semErro('insert().select().single()', um)
  conferir('padroes do banco: tipo, status, origem', um.data?.tipo === 'parcela_unica' && um.data?.status === 'aguardando' && um.data?.origem === 'manual', JSON.stringify(um.data))

  semErro('update por id', await db.from('lancamentos').update({ status: 'pago' }).eq('id', um.data.id))
  const { data: pago } = await db.from('lancamentos').select('status').eq('id', um.data.id).single()
  conferir('update gravou', pago?.status === 'pago')

  semErro('update em massa (marcar cartao como pago)', await db.from('lancamentos').update({ status: 'pago' }).eq('mes', MES).eq('ano', ANO).eq('dono', 'eu').eq('origem', 'cartao'))
  const { data: pagos } = await db.from('lancamentos').select('id').eq('mes', MES).eq('ano', ANO).eq('status', 'pago')
  conferir('4 pagos apos update em massa', pagos?.length === 4, String(pagos?.length))

  const invalido = await db.from('lancamentos').insert({ dono: 'vizinho', mes: MES, ano: ANO, valor: 1 })
  conferir('dono invalido e recusado (CHECK)', !!invalido.error && invalido.error.code === '23514', JSON.stringify(invalido.error))
  const mesInvalido = await db.from('lancamentos').insert({ dono: 'eu', mes: 13, ano: ANO, valor: 1 })
  conferir('mes 13 e recusado', !!mesInvalido.error)
  const semFiltro = await db.from('lancamentos').delete()
  conferir('delete sem filtro e recusado', !!semFiltro.error, 'APAGOU SEM FILTRO')
  const updSemFiltro = await db.from('lancamentos').update({ valor: 0 })
  conferir('update sem filtro e recusado', !!updSemFiltro.error, 'ATUALIZOU SEM FILTRO')
  const colunaErrada = await db.from('lancamentos').insert({ dono: 'eu', mes: MES, ano: ANO, valor: 1, coluna_inventada: 1 })
  conferir('coluna desconhecida e recusada', colunaErrada.error?.code === '42703')
  const tabelaErrada = await db.from('credenciais').select('*')
  conferir('tabela de senhas nao e acessivel pela API', !!tabelaErrada.error && tabelaErrada.data === null, JSON.stringify(tabelaErrada.data))

  semErro('delete por id', await db.from('lancamentos').delete().eq('id', um.data.id))
  semErro('zerar cartao do mes', await db.from('lancamentos').delete().eq('mes', MES).eq('ano', ANO).eq('origem', 'cartao'))
  const { data: resto } = await db.from('lancamentos').select('id').eq('mes', MES).eq('ano', ANO)
  conferir('mes de teste ficou vazio', resto?.length === 0, String(resto?.length))
}

console.log('\nrendas (upsert por dono+mes+ano)')
{
  semErro('upsert cria', await db.from('rendas').upsert({ user_id: uid, dono: 'eu', mes: MES, ano: ANO, valor: 5000 }, { onConflict: 'dono,mes,ano' }))
  const { data: a } = await db.from('rendas').select('*').eq('dono', 'eu').eq('mes', MES).eq('ano', ANO).maybeSingle()
  semErro('upsert atualiza', await db.from('rendas').upsert({ user_id: uid, dono: 'eu', mes: MES, ano: ANO, valor: 6100.5 }, { onConflict: 'dono,mes,ano' }))
  const { data: todas } = await db.from('rendas').select('*').eq('dono', 'eu').eq('mes', MES).eq('ano', ANO)
  conferir('continua uma linha so', todas?.length === 1, String(todas?.length))
  conferir('valor atualizado', todas?.[0]?.valor === 6100.5)
  conferir('id original preservado', todas?.[0]?.id === a?.id)
  await db.from('rendas').delete().eq('id', a.id)
}

console.log('\ncategorias (keywords em lista, exclusao solta os lancamentos)')
{
  const cat = await db.from('categorias').insert({ nome: 'Teste Ágil', icone: '🧪', cor: '#123456', keywords: ['pão de açúcar', "d'água"] }).select().single()
  semErro('insert com keywords', cat)
  conferir('keywords volta como lista', Array.isArray(cat.data?.keywords) && cat.data.keywords[1] === "d'água", JSON.stringify(cat.data?.keywords))
  semErro('update keywords', await db.from('categorias').update({ nome: 'Teste Ágil 2', keywords: [] }).eq('id', cat.data.id))
  const l = await db.from('lancamentos').insert({ user_id: uid, dono: 'eu', mes: MES, ano: ANO, categoria_id: cat.data.id, descricao: 'Com categoria', valor: 1 }).select().single()
  semErro('delete categoria em uso', await db.from('categorias').delete().eq('id', cat.data.id))
  const { data: solto } = await db.from('lancamentos').select('categoria_id').eq('id', l.data.id).single()
  conferir('lancamento continua, sem categoria (SET NULL)', solto && solto.categoria_id === null, JSON.stringify(solto))
  await db.from('lancamentos').delete().eq('id', l.data.id)
}

console.log('\ncofrinhos e aportes (funcao salvar_cofrinho + gatilho de saldo)')
{
  semErro('rpc cria', await db.rpc('salvar_cofrinho', { p_id: null, p_nome: 'Cofre teste', p_icone: '🧪', p_cor: '#123456', p_valor_alvo: 1000, p_data_fim: '2031-12-31', p_descricao: null }))
  const { data: cofres } = await db.from('cofrinhos').select('*').order('created_at')
  const cofre = cofres.find(c => c.nome === 'Cofre teste')
  conferir('cofrinho criado com saldo 0', cofre?.valor_atual === 0 && cofre?.concluido === false, JSON.stringify(cofre))
  semErro('rpc edita', await db.rpc('salvar_cofrinho', { p_id: cofre.id, p_nome: 'Cofre teste', p_icone: '🧪', p_cor: '#123456', p_valor_alvo: 1500, p_data_fim: null, p_descricao: 'editado' }))

  semErro('aporte 1', await db.from('aportes_cofrinhos').insert({ cofrinho_id: cofre.id, user_id: uid, dono: 'eu', valor: 0.1, data: '2031-06-01', observacao: null }))
  semErro('aporte 2', await db.from('aportes_cofrinhos').insert({ cofrinho_id: cofre.id, user_id: uid, dono: 'esposa', valor: 0.2, data: '2031-06-02', observacao: 'x' }))
  const { data: depois } = await db.from('cofrinhos').select('*').eq('id', cofre.id).single()
  conferir('saldo somou os aportes sem erro de centavo (0.1 + 0.2 = 0.3)', depois?.valor_atual === 0.3, String(depois?.valor_atual))
  conferir('edicao nao mexeu no saldo', depois?.valor_alvo === 1500 && depois?.descricao === 'editado' && depois?.data_fim === null)
  const { data: aportes } = await db.from('aportes_cofrinhos').select('*').eq('cofrinho_id', cofre.id).order('data', { ascending: false })
  conferir('aportes ordenados por data desc', aportes?.map(a => a.valor).join() === '0.2,0.1')

  const orfao = await db.from('aportes_cofrinhos').insert({ cofrinho_id: '00000000-0000-0000-0000-00000000dead', dono: 'eu', valor: 1 })
  conferir('aporte em cofrinho inexistente e recusado', !!orfao.error, 'aceitou')

  semErro('delete cofrinho', await db.from('cofrinhos').delete().eq('id', cofre.id))
  const { data: sobras } = await db.from('aportes_cofrinhos').select('id').eq('cofrinho_id', cofre.id)
  conferir('aportes do cofrinho apagados junto (CASCADE)', sobras?.length === 0, String(sobras?.length))
}

console.log('\nfreelas (booleano e data)')
{
  const f = await db.from('freelas').insert({ dono: 'eu', mes: MES, ano: ANO, nome_servico: 'Freela teste', valor: 960, recebido: false, data_pagamento: '2031-06-20' }).select().single()
  semErro('insert', f)
  conferir('recebido volta como false', f.data?.recebido === false, String(f.data?.recebido))
  await db.from('freelas').update({ recebido: true }).eq('id', f.data.id)
  const { data: recebidos } = await db.from('freelas').select('valor').eq('recebido', true).eq('mes', MES).eq('ano', ANO)
  conferir('filtro por recebido = true', recebidos?.length === 1 && recebidos[0].valor === 960)
  await db.from('freelas').update({ data_pagamento: null }).eq('id', f.data.id)
  const { data: semData } = await db.from('freelas').select('data_pagamento,recebido').eq('id', f.data.id).single()
  conferir('data limpa vira null', semData?.data_pagamento === null && semData?.recebido === true)
  await db.from('freelas').delete().eq('id', f.data.id)
}

console.log('\nperfil e senha')
{
  const antes = await db.from('perfis').select('*').eq('dono', 'eu').single()
  semErro('upsert do nome', await db.from('perfis').upsert({ id: antes.data.id, dono: 'eu', nome: 'Nome Teste', updated_at: new Date().toISOString() }, { onConflict: 'id' }))
  const meio = await db.from('perfis').select('*').eq('dono', 'eu').single()
  conferir('nome mudou, foto preservada', meio.data?.nome === 'Nome Teste' && meio.data?.avatar_url === antes.data.avatar_url)
  await db.from('perfis').upsert({ id: antes.data.id, dono: 'eu', nome: antes.data.nome, updated_at: antes.data.updated_at }, { onConflict: 'id' })
  const fim = await db.from('perfis').select('*').eq('dono', 'eu').single()
  conferir('perfil restaurado', JSON.stringify(fim.data) === JSON.stringify(antes.data))

  const errada = await db.auth.entrar('eu', 'senha-errada-de-teste')
  conferir('senha errada e recusada', errada.erro !== null)
  conferir('senha curta e recusada na troca', (await db.auth.trocarSenha('123')).error !== null)
  conferir('senha so com numeros e recusada', (await db.auth.trocarSenha('1234567890')).error !== null)
  const troca = await db.auth.trocarSenha(env.SENHA_TESTE_LOCAL + '-nova')
  semErro('troca de senha', troca)
  conferir('sessao antiga cai apos a troca', (await db.from('rendas').select('id').limit(1)).status === 401)
  token = troca.token
  conferir('sessao nova funciona', !(await db.from('rendas').select('id').limit(1)).error)
  conferir('senha antiga para de valer', (await db.auth.entrar('eu', env.SENHA_TESTE_LOCAL)).erro !== null)
  conferir('senha nova vale', (await db.auth.entrar('eu', env.SENHA_TESTE_LOCAL + '-nova')).erro === null)
  token = (await db.auth.trocarSenha(env.SENHA_TESTE_LOCAL)).token

  const foto = await fetch(base + antes.data.avatar_url)
  conferir('foto de perfil e servida', foto.ok && (await foto.arrayBuffer()).byteLength > 1000, `${foto.status}`)
}

console.log(`\n${ok} verificacoes ok · ${falhas.length} falha(s)`)
falhas.forEach(f => console.log('  FALHOU: ' + f))
process.exit(falhas.length ? 1 : 0)
