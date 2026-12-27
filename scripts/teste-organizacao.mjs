// Confere datas, repeticoes e o "adicionar rapido" (lib/organizacao.ts).
// Nao usa banco nem rede.
//   node scripts/teste-organizacao.mjs
import { interpretar, proximaOcorrencia, ocorrencias, aconteceEm, somarMeses, rotuloDia, fimPadrao } from '../lib/organizacao.ts'

let ok = 0, falhou = 0
const igual = (t, v, e) => { const a = JSON.stringify(v), b = JSON.stringify(e); a === b ? ok++ : falhou++; if (a !== b) console.log(`  ERRO ${t}\n       veio ${a}\n       era  ${b}`) }

const HOJE = '2026-12-27' // domingo
const P = [{ id: 'p1', nome: 'Petron' }, { id: 'p2', nome: 'Tiago Tessmann' }]
const casos = [
  ['Ligar pro cliente amanhã 14h p1 #Petron @urgente', { titulo: 'Ligar pro cliente', prazo: '2026-12-28T14:00', prioridade: 'urgente', projetoId: 'p1', etiquetas: ['urgente'] }],
  ['Consulta dentista hoje 16:30', { titulo: 'Consulta dentista', prazo: '2026-12-27T16:30' }],
  ['Pagar contas todo dia 10', { titulo: 'Pagar contas', prazo: '2027-01-10', recorrencia: 'mensal' }],
  ['Academia seg qua sex', { titulo: 'Academia', prazo: '2026-12-28', recorrencia: 'seg,qua,sex' }],
  ['Reunião toda terça às 9h30', { titulo: 'Reunião', prazo: '2026-12-29T09:30', recorrencia: 'ter' }],
  ['Culto todo domingo 10h', { titulo: 'Culto', prazo: '2026-12-27T10:00', recorrencia: 'dom' }],
  ['Entregar vídeo sexta', { titulo: 'Entregar vídeo', prazo: '2027-01-01' }],
  ['Entregar na terça-feira', { titulo: 'Entregar', prazo: '2026-12-29' }],
  ['Aniversário 15/03', { titulo: 'Aniversário', prazo: '2027-03-15' }],
  ['Viagem 3 de fevereiro', { titulo: 'Viagem', prazo: '2027-02-03' }],
  ['Boleto dia 31', { titulo: 'Boleto', prazo: '2026-12-31' }],
  ['Backup dias úteis', { titulo: 'Backup', prazo: '2026-12-28', recorrencia: 'seg,ter,qua,qui,sex' }],
  ['Beber água todo dia', { titulo: 'Beber água', prazo: '2026-12-27', recorrencia: 'diaria' }],
  ['Renovar em 5 dias', { titulo: 'Renovar', prazo: '2027-01-01' }],
  ['Roteiro #tiago p2', { titulo: 'Roteiro', prazo: null, prioridade: 'alta', projetoId: 'p2' }],
  // nao pode comer texto que so parece data, projeto ou hora
  ['Comprar 2 pneus', { titulo: 'Comprar 2 pneus', prazo: null }],
  ['Segundo corte do vídeo', { titulo: 'Segundo corte do vídeo', prazo: null }],
  ['Exterior da casa', { titulo: 'Exterior da casa', prazo: null }],
  ['Ideia #semprojeto', { titulo: 'Ideia #semprojeto', prazo: null }],
  ['Ver proporção 40/60', { titulo: 'Ver proporção 40/60', prazo: null }],
]
for (const [texto, espera] of casos) {
  const { trechos, ...r } = interpretar(texto, P, HOJE)
  igual(texto, r, { titulo: '', prazo: null, prioridade: null, projetoId: null, etiquetas: [], recorrencia: null, ...espera })
}

igual('diaria atrasada pula para amanha', proximaOcorrencia('2026-12-20', 'diaria', HOJE), '2026-12-28')
igual('semanal mantem o horario', proximaOcorrencia('2026-12-27T08:00', 'semanal', HOJE), '2027-01-03T08:00')
igual('adiantada anda uma vez', proximaOcorrencia('2026-12-30', 'semanal', HOJE), '2027-01-06')
igual('dias uteis na sexta', proximaOcorrencia('2027-01-01', 'seg,ter,qua,qui,sex', '2027-01-01'), '2027-01-04')
igual('31 de janeiro + 1 mes', somarMeses('2027-01-31', 1), '2027-02-28')
igual('dezembro + 1 mes', somarMeses('2026-12-15', 1), '2027-01-15')
igual('fim padrao vira o dia', fimPadrao('2026-12-31T23:30'), '2027-01-01T00:30')
igual('rotulos', ['2026-12-27', '2026-12-28', '2026-12-26', '2026-12-30', '2027-01-10', '2026-12-01'].map(d => rotuloDia(d, HOJE)), ['Hoje', 'Amanhã', 'Ontem', 'Quarta', '10 jan 2027', '1 dez'])

const ev = (id, inicio, fim, recorrencia = 'unico') => ({ id, titulo: id, inicio, fim, local: null, recorrencia, projeto_id: null })
const dias = (e, de, ate) => ocorrencias([e], de, ate).map(o => o.inicio.slice(0, 10))
igual('semanal no mes', dias(ev('s', '2026-08-10T19:00', '2026-08-10T20:00', 'semanal'), '2026-12-27', '2027-01-20'), ['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18'])
igual('semanal nao existe antes de comecar', dias(ev('s', '2026-08-10T19:00', null, 'semanal'), '2026-07-01', '2026-08-18'), ['2026-08-10', '2026-08-17'])
igual('mensal dia 31', dias(ev('m', '2027-01-31T10:00', null, 'mensal'), '2027-01-01', '2027-04-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
const longo = ocorrencias([ev('l', '2026-08-20T09:00', '2026-08-22T18:00')], '2026-08-21', '2026-08-21')
igual('evento de 3 dias aparece no meio', longo.length, 1)
igual('e cobre os 3 dias', ['2026-08-19', '2026-08-20', '2026-08-21', '2026-08-22', '2026-08-23'].map(d => aconteceEm(longo[0], d)), [false, true, true, true, false])
igual('festa ate meia-noite fica num dia so', aconteceEm(ocorrencias([ev('f', '2026-12-31T22:00', '2027-01-01T00:00')], '2026-12-31', '2027-01-02')[0], '2027-01-01'), false)

console.log(`${ok} ok · ${falhou} falha(s)`)
process.exit(falhou ? 1 : 0)
