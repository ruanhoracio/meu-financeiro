// Tipos e pequenos tradutores dos dados do Nubank (tabelas pluggy_*).

export type ContaBanco = {
  id: string
  tipo: 'BANK' | 'CREDIT'
  nome: string | null
  final: string | null
  saldo: number
  limite: number | null
  disponivel: number | null
  minimo: number | null
  fechamento: string | null
  vencimento: string | null
  bandeira: string | null
  nivel: string | null
}

export type Movimento = {
  id: string
  conta_id: string
  data: string
  descricao: string | null
  valor: number
  tipo: 'DEBIT' | 'CREDIT' | null
  status: 'POSTED' | 'PENDING' | null
  categoria: string | null
  operacao: string | null
  contraparte: string | null
  cartao_final: string | null
  parcela: number | null
  parcelas: number | null
  data_compra: string | null
  fatura: string | null
}

export type Fatura = { id: string; vencimento: string; fechamento: string | null; total: number; minimo: number | null }

/** Uma aplicacao ativa (caixinha). A Pluggy nao informa o nome que a pessoa deu. */
export type Investimento = {
  id: string
  tipo: string | null
  /** ja sem imposto */
  saldo: number
  bruto: number | null
  aplicado: number | null
  resgatavel: number | null
  /** 120 = 120% do indexador */
  taxa: number | null
  indexador: string | null
  data: string | null
  vencimento: string | null
}

export type EstadoBanco = {
  /** quando o app copiou os dados da Pluggy pela ultima vez */
  sincronizadoEm: string | null
  /** quando o app perguntou a Pluggy pela ultima vez (a cada 10 min) */
  verificadoEm: string | null
  /** quando a Pluggy leu o banco pela ultima vez */
  bancoAtualizadoEm: string | null
  /** quando a Pluggy pretende ler o banco de novo (ela decide; cerca de 1x por dia) */
  proximaLeitura: string | null
  statusConexao: string | null
  erro: string | null
}

export type DadosBanco = { contas: ContaBanco[]; faturas: Fatura[]; cartao: Movimento[]; investimentos: Investimento[] | null; estado: EstadoBanco }

const CATEGORIAS: Record<string, string> = {
  'Shopping': 'Compras', 'Investments': 'Investimentos', 'Gas stations': 'Combustível', 'Groceries': 'Mercado',
  'Transfers': 'Transferências', 'Same person transfer': 'Entre contas', 'Eating out': 'Alimentação',
  'Clothing': 'Vestuário', 'Tolls and in vehicle payment': 'Pedágio', 'Tax on financial operations': 'IOF',
  'Digital services': 'Serviços digitais', 'Services': 'Serviços', 'Pharmacy': 'Farmácia',
  'Kids and toys': 'Crianças', 'Houseware': 'Casa', 'Vehicle maintenance': 'Veículo', 'Tickets': 'Ingressos',
  'Bicycle': 'Bicicleta', 'Credit card payment': 'Pagamento de fatura', 'Donations': 'Doações', 'Rent': 'Aluguel',
  'Leisure': 'Lazer',
}
export const categoriaPt = (c: string | null) => (c ? CATEGORIAS[c] ?? c : 'Outros')

const TRANSFERENCIAS = new Set(['PIX', 'TED', 'DOC', 'TRANSFERENCIA_MESMA_INSTITUICAO'])
export const ehTransferencia = (m: Movimento) => TRANSFERENCIAS.has(m.operacao ?? '')

/** Aplicacoes e resgates automaticos (RDB / caixinha): ruido no extrato. */
export const ehCaixinha = (m: Movimento) =>
  m.operacao === 'RESGATE_APLIC_FINANCEIRA' || m.operacao === 'TRANSFERENCIA_SALDO_RESERVADO' || /\bRDB\b/i.test(m.descricao ?? '')

const titulo = (s: string) =>
  s.toLowerCase().replace(/(^|[\s*/-])([a-zà-ú])/g, (_, a, b) => a + b.toUpperCase())

/** "Compra no débito|M M ROSSO" -> { titulo: "M M Rosso", sub: "Compra no débito" } */
export function rotuloMovimento(m: Movimento): { titulo: string; sub: string } {
  const [antes, depois] = (m.descricao ?? '').split('|')
  if (ehCaixinha(m)) return { titulo: m.valor > 0 ? 'Resgate da caixinha' : 'Guardado na caixinha', sub: 'Automático' }
  if (ehTransferencia(m)) {
    // MEI aparece como "57.197.629 NOME": tira o numero da frente
    const quem = (m.contraparte || depois || antes).replace(/^[\d./-]+\s+/, '')
    return { titulo: titulo(quem), sub: m.valor > 0 ? 'Pix recebido' : 'Pix enviado' }
  }
  if (depois) return { titulo: titulo(depois), sub: antes }
  return { titulo: antes || 'Movimento', sub: categoriaPt(m.categoria) }
}

/** Dia no horario de Brasilia (UTC-3), 'YYYY-MM-DD'. */
export const diaLocal = (iso: string) => new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(0, 10)

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
export const nomeMes = (aaaaMm: string) => MESES[Number(aaaaMm.slice(5, 7)) - 1]
export const mesCurto = (aaaaMm: string) => nomeMes(aaaaMm).slice(0, 3).toLowerCase()

export function rotuloDia(dia: string): string {
  const hoje = diaLocal(new Date().toISOString())
  const ontem = diaLocal(new Date(Date.now() - 86_400_000).toISOString())
  if (dia === hoje) return 'Hoje'
  if (dia === ontem) return 'Ontem'
  const d = new Date(dia + 'T12:00:00Z')
  return d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' }).replace(/\./g, '')
}

export function haQuanto(iso: string | null): string {
  if (!iso) return 'nunca'
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000))
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `há ${h} h`
  return `há ${Math.round(h / 24)} d`
}

/** Separa "R$ 1.761,21" em { inteiro: "R$ 1.761", centavos: ",21" } para o numero grande. */
export function partesValor(valor: number): { inteiro: string; centavos: string } {
  const txt = valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  const i = txt.lastIndexOf(',')
  return { inteiro: txt.slice(0, i), centavos: txt.slice(i) }
}

/** "hoje às 17:08", "ontem às 09:30", "25/12 às 14:00" no horario de Brasilia. */
export function quando(iso: string | null): string {
  if (!iso) return '—'
  const dia = diaLocal(iso)
  const hora = new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(11, 16)
  const hoje = diaLocal(new Date().toISOString())
  const ontem = diaLocal(new Date(Date.now() - 86_400_000).toISOString())
  const amanha = diaLocal(new Date(Date.now() + 86_400_000).toISOString())
  const rotulo = dia === hoje ? 'hoje' : dia === ontem ? 'ontem' : dia === amanha ? 'amanhã' : `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
  return `${rotulo} às ${hora}`
}
