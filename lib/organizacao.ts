// Tarefas, agenda e notas: tipos, datas, repeticoes e o "adicionar rapido".
//
// Prazo e horario sao texto no relogio de quem usa: 'YYYY-MM-DD' (o dia
// todo) ou 'YYYY-MM-DDTHH:MM'. Assim ordenam e comparam como texto, e o
// fuso nunca muda o dia de uma tarefa.
//
// Sem imports e so com sintaxe apagavel de TypeScript, para scripts/
// poderem carregar este arquivo direto no Node.

export type Prioridade = 'urgente' | 'alta' | 'media' | 'baixa'

export type Projeto = { id: string; nome: string; tipo: string; cor: string; ativo: boolean; meta_videos_mensal: number }

export type Tarefa = {
  id: string
  titulo: string
  descricao: string | null
  projeto_id: string | null
  prazo: string | null
  prioridade: Prioridade
  status: 'aberta' | 'fazendo' | 'concluida' | 'cancelada'
  recorrencia: string | null
  parent_id: string | null
  etiquetas: string[]
  ordem: number
  concluida_em: string | null
  criado_em: string
}

export type Evento = {
  id: string
  titulo: string
  inicio: string
  fim: string | null
  local: string | null
  recorrencia: 'unico' | 'semanal' | 'mensal'
  projeto_id: string | null
}

export type Nota = {
  id: string
  titulo: string | null
  conteudo: string
  tags: string[]
  projeto_id: string | null
  criado_em: string
  atualizado_em: string
}

/** Um dia em que o evento acontece (os que se repetem geram varios). */
export type Ocorrencia = { chave: string; evento: Evento; inicio: string; fim: string }

export const PRIORIDADES: { valor: Prioridade; nome: string }[] = [
  { valor: 'urgente', nome: 'Urgente' },
  { valor: 'alta', nome: 'Alta' },
  { valor: 'media', nome: 'Média' },
  { valor: 'baixa', nome: 'Baixa' },
]
export const ORDEM_PRIORIDADE: Record<Prioridade, number> = { urgente: 0, alta: 1, media: 2, baixa: 3 }

export const REPETICOES = [
  { valor: '', nome: 'Não repete' },
  { valor: 'diaria', nome: 'Todo dia' },
  { valor: 'seg,ter,qua,qui,sex', nome: 'Dias úteis' },
  { valor: 'semanal', nome: 'Toda semana' },
  { valor: 'mensal', nome: 'Todo mês' },
]

export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
export const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const SIGLAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab']

// ---- datas ----

const dois = (n: number) => String(n).padStart(2, '0')

export function paraDia(d: Date): string {
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`
}

/** Meio-dia, para somar dias sem tropecar em horario de verao. */
export function deDia(iso: string): Date {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(a, m - 1, d, 12)
}

export const hojeDia = () => paraDia(new Date())
export const horaDe = (iso: string | null) => (iso && iso.length > 10 ? iso.slice(11, 16) : null)

export function somarDias(iso: string, n: number): string {
  const d = deDia(iso)
  d.setDate(d.getDate() + n)
  return paraDia(d)
}

export const distancia = (de: string, ate: string) => Math.round((deDia(ate).getTime() - deDia(de).getTime()) / 86_400_000)

/** Mesmo dia `n` meses depois; 31 cai no ultimo dia de um mes mais curto. */
export function somarMeses(iso: string, n: number): string {
  const d = deDia(iso)
  const ultimo = new Date(d.getFullYear(), d.getMonth() + n + 1, 0, 12)
  ultimo.setDate(Math.min(d.getDate(), ultimo.getDate()))
  return paraDia(ultimo)
}

/** Troca o dia e mantem o horario, se houver. */
export const comDia = (iso: string, dia: string) => dia + iso.slice(10)

function somarHora(iso: string): string {
  const [h, m] = iso.slice(11).split(':').map(Number)
  return h === 23 ? `${somarDias(iso, 1)}T00:${dois(m)}` : `${iso.slice(0, 10)}T${dois(h + 1)}:${dois(m)}`
}
export const fimPadrao = (inicio: string) => somarHora(inicio)

export function rotuloDia(iso: string, hoje: string): string {
  const dia = iso.slice(0, 10)
  const n = distancia(hoje, dia)
  if (n === 0) return 'Hoje'
  if (n === 1) return 'Amanhã'
  if (n === -1) return 'Ontem'
  if (n > 1 && n < 7) return DIAS[deDia(dia).getDay()]
  const d = deDia(dia)
  const ano = dia.slice(0, 4) === hoje.slice(0, 4) ? '' : ` ${d.getFullYear()}`
  return `${d.getDate()} ${MESES[d.getMonth()].slice(0, 3).toLowerCase()}${ano}`
}

export function diaPorExtenso(iso: string): string {
  const d = deDia(iso)
  return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()].toLowerCase()}`
}

export function rotuloRepeticao(rec: string | null): string | null {
  if (!rec) return null
  return REPETICOES.find(r => r.valor === rec)?.nome ?? rec.split(',').join(', ')
}

// ---- repeticoes ----

function passo(dia: string, rec: string): string {
  if (rec === 'diaria') return somarDias(dia, 1)
  if (rec === 'mensal') return somarMeses(dia, 1)
  const dias = rec.split(',').map(s => SIGLAS.indexOf(s.trim())).filter(n => n >= 0)
  for (let i = 1; i <= 7 && dias.length; i++) {
    const candidato = somarDias(dia, i)
    if (dias.includes(deDia(candidato).getDay())) return candidato
  }
  return somarDias(dia, 7)
}

/** Proximo prazo de uma tarefa repetida concluida hoje: sempre depois de hoje. */
export function proximaOcorrencia(prazo: string, rec: string, hoje: string): string {
  let dia = prazo.slice(0, 10)
  do dia = passo(dia, rec)
  while (dia <= hoje)
  return comDia(prazo, dia)
}

/** Tudo que acontece entre dois dias (inclusive), ja com as repeticoes. */
export function ocorrencias(eventos: Evento[], de: string, ate: string): Ocorrencia[] {
  const saida: Ocorrencia[] = []
  for (const evento of eventos) {
    const base = evento.inicio.slice(0, 10)
    const fim = evento.fim ?? fimPadrao(evento.inicio)
    const duracao = Math.max(0, distancia(base, fim))
    const incluir = (dia: string) => {
      const ultimo = somarDias(dia, duracao)
      if (dia <= ate && ultimo >= de) {
        saida.push({ chave: `${evento.id}_${dia}`, evento, inicio: comDia(evento.inicio, dia), fim: comDia(fim, ultimo) })
      }
    }
    if (evento.recorrencia === 'semanal') {
      const pular = Math.max(0, Math.floor(distancia(base, somarDias(de, -duracao)) / 7))
      for (let dia = somarDias(base, pular * 7); dia <= ate; dia = somarDias(dia, 7)) incluir(dia)
    } else if (evento.recorrencia === 'mensal') {
      // sempre a partir do dia original: 31 vira 28 em fevereiro e volta a 31
      for (let n = 0, dia = base; dia <= ate; dia = somarMeses(base, ++n)) incluir(dia)
    } else incluir(base)
  }
  return saida.sort((a, b) => a.inicio.localeCompare(b.inicio) || a.evento.titulo.localeCompare(b.evento.titulo))
}

/** Um evento que termina a meia-noite nao ocupa o dia seguinte. */
export function aconteceEm(o: Ocorrencia, dia: string): boolean {
  const inicio = o.inicio.slice(0, 10), fim = o.fim.slice(0, 10)
  if (dia === inicio) return true
  return dia > inicio && (dia < fim || (dia === fim && horaDe(o.fim) !== '00:00'))
}

// ---- adicionar rapido ----
// "Ligar pro cliente amanhã 14h p1 #Petron @urgente"
// "Pagar contas todo dia 10" · "Academia seg qua sex"

export type Interpretacao = {
  titulo: string
  prazo: string | null
  prioridade: Prioridade | null
  projetoId: string | null
  etiquetas: string[]
  recorrencia: string | null
  trechos: string[]
}

const POR_P: Record<string, Prioridade> = { p1: 'urgente', p2: 'alta', p3: 'media', p4: 'baixa' }
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const NOME_DIA = '(?:segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo|seg|ter|qua|qui|sex|s[áa]b|dom)(?:s?-feiras?|s)?'
const INI = '(?<![\\p{L}\\p{N}])', FIM = '(?![\\p{L}\\p{N}])'
const re = (corpo: string) => new RegExp(INI + corpo + FIM, 'iu')
const numeroDoDia = (nome: string) => SIGLAS.indexOf(semAcento(nome).slice(0, 3))

export function interpretar(entrada: string, projetos: { id: string; nome: string }[] = [], hoje = hojeDia()): Interpretacao {
  let texto = entrada
  const trechos: string[] = []
  const achar = (r: RegExp): RegExpMatchArray | null => {
    const m = texto.match(r)
    if (m) {
      trechos.push(m[0].trim())
      texto = texto.replace(m[0], ' ')
    }
    return m
  }

  const mp = achar(re('(p[1-4])'))
  const prioridade = mp ? POR_P[mp[1].toLowerCase()] : null

  let projetoId: string | null = null
  const mproj = texto.match(/(?:^|\s)#([\p{L}\p{N}_-]+)/u)
  if (mproj) {
    const chave = semAcento(mproj[1])
    const achado = projetos.find(p => semAcento(p.nome).replace(/\s+/g, '').startsWith(chave))
    // projeto que nao existe fica no titulo, para nao sumir com o que foi escrito
    if (achado) {
      projetoId = achado.id
      achar(/(?:^|\s)#([\p{L}\p{N}_-]+)/u)
    }
  }

  const etiquetas: string[] = []
  for (let m; (m = achar(/(?:^|\s)@([\p{L}\p{N}_-]+)/u)); ) etiquetas.push(m[1].toLowerCase())

  let recorrencia: string | null = null
  let dia: string | null = null
  let m: RegExpMatchArray | null

  const proximoSemana = (alvo: number, incluirHoje: boolean) => {
    const delta = (alvo - deDia(hoje).getDay() + 7) % 7
    return somarDias(hoje, delta === 0 && !incluirHoje ? 7 : delta)
  }
  // dia do mes, neste mes ou no proximo em que ele exista e ainda nao passou
  const proximoDoMes = (n: number): string | null => {
    if (n < 1 || n > 31) return null
    const h = deDia(hoje)
    for (let i = 0; i < 4; i++) {
      const d = new Date(h.getFullYear(), h.getMonth() + i, n, 12)
      if (d.getDate() === n && paraDia(d) >= hoje) return paraDia(d)
    }
    return null
  }
  const dataValida = (a: number, mes: number, d: number): string | null => {
    const x = new Date(a, mes, d, 12)
    return x.getMonth() === mes && x.getDate() === d ? paraDia(x) : null
  }
  const semAno = (mes: number, d: number): string | null => {
    const a = Number(hoje.slice(0, 4))
    const este = dataValida(a, mes, d)
    return este && este >= hoje ? este : dataValida(a + 1, mes, d)
  }

  if ((m = achar(re('todo\\s+dia\\s+(\\d{1,2})')))) { recorrencia = 'mensal'; dia = proximoDoMes(Number(m[1])) }
  else if (achar(re('(?:dias?\\s+[úu]te(?:is|l)|todo\\s+dia\\s+[úu]til)'))) {
    recorrencia = 'seg,ter,qua,qui,sex'
    dia = [0, 1, 2].map(n => somarDias(hoje, n)).find(d => ![0, 6].includes(deDia(d).getDay()))!
  }
  else if (achar(re('(?:todo\\s+dia|todos\\s+os\\s+dias|diariamente)'))) recorrencia = 'diaria'
  else if (achar(re('(?:toda\\s+semana|semanalmente)'))) recorrencia = 'semanal'
  else if (achar(re('(?:todo\\s+m[êe]s|mensalmente)'))) recorrencia = 'mensal'
  else if ((m = achar(re(`(?:tod[ao]s?\\s+(?:[ao]s\\s+)?)?(${NOME_DIA}(?:(?:\\s*,\\s*|\\s+e\\s+|\\s+)${NOME_DIA})+)`)))
        || (m = achar(re(`tod[ao]s?\\s+(?:[ao]s\\s+)?(${NOME_DIA})`)))) {
    const dias = [...new Set(m[1].split(/\s*,\s*|\s+e\s+|\s+/i).map(numeroDoDia))].filter(n => n >= 0).sort()
    recorrencia = dias.map(n => SIGLAS[n]).join(',')
    dia = dias.map(n => proximoSemana(n, true)).sort()[0]
  }

  if (!dia) {
    if (achar(re('depois\\s+de\\s+amanh[ãa]'))) dia = somarDias(hoje, 2)
    else if (achar(re('amanh[ãa]'))) dia = somarDias(hoje, 1)
    else if (achar(re('hoje'))) dia = hoje
    else if (achar(re('(?:semana\\s+que\\s+vem|pr[óo]xima\\s+semana)'))) dia = somarDias(hoje, 7)
    else if ((m = texto.match(re('(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?')))) {
      const [d, mes] = [Number(m[1]), Number(m[2]) - 1]
      const ano = m[3] ? Number(m[3]) + (m[3].length === 2 ? 2000 : 0) : null
      dia = mes < 0 || mes > 11 ? null : ano ? dataValida(ano, mes, d) : semAno(mes, d)
      if (dia) achar(re('(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?'))
    }
    else if ((m = achar(re(`(\\d{1,2})\\s+de\\s+(${MES3.join('|')})\\p{L}*`)))) dia = semAno(MES3.indexOf(m[2].toLowerCase()), Number(m[1]))
    else if ((m = achar(re('(?:no\\s+)?dia\\s+(\\d{1,2})')))) dia = proximoDoMes(Number(m[1]))
    else if ((m = achar(re(`(?:n[ao]\\s+|pr[óo]xim[ao]\\s+)?(${NOME_DIA})`)))) dia = proximoSemana(numeroDoDia(m[1]), false)
    else if ((m = achar(re('(?:em|daqui\\s+a)\\s+(\\d{1,2})\\s+dias?')))) dia = somarDias(hoje, Number(m[1]))
  }

  // "14h", "14h30", "14:30"; sozinho, vale para hoje
  let hora: string | null = null
  const rHora = re('(?:[àaá]s\\s+)?(\\d{1,2})(?::(\\d{2})|h(\\d{2})?)')
  m = texto.match(rHora)
  if (m && Number(m[1]) < 24 && Number(m[2] ?? m[3] ?? 0) < 60) {
    hora = `${dois(Number(m[1]))}:${m[2] ?? m[3] ?? '00'}`
    achar(rHora)
  }
  if ((recorrencia || hora) && !dia) dia = hoje

  return {
    titulo: texto.replace(/\s{2,}/g, ' ').replace(/^[\s,;:-]+|[\s,;:-]+$/g, ''),
    prazo: dia && (hora ? `${dia}T${hora}` : dia),
    prioridade, projetoId, etiquetas, recorrencia, trechos,
  }
}
