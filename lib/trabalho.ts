// Pipeline, Entregas, Conteudos e Links: tipos, nomes e contas simples.
// Datas seguem lib/organizacao.ts (texto no relogio de quem usa).

export type Etapa = 'briefing' | 'cortando' | 'revisao' | 'entregue'

export type Video = {
  id: string
  titulo: string
  projeto_id: string | null
  formato: string
  estagio: Etapa
  prazo: string | null
  estimativa_horas: number | null
  horas_reais: number | null
  aguardando: string
  link_bruto: string | null
  link_entrega: string | null
  instrucoes: string | null
  rodadas_alteracao: number
  movido_em: string
  entregue_em: string | null
  criado_em: string
}

export type Entrega = {
  id: string
  titulo: string
  formato: string
  concluido: boolean
  mes: number
  ano: number
  projeto_id: string | null
  /** preenchido quando nasceu do Pipeline */
  video_id: string | null
  criado_em: string
}

export type Conteudo = {
  id: string
  titulo: string
  roteiro: string | null
  status: string
  canais: string[]
  data: string | null
  link: string | null
  ordem: number
  zernio_post_id: string | null
  zernio_status: string | null
  sincronizado_em: string | null
}

export type LinkUtil = {
  id: string
  url: string
  titulo: string | null
  descricao: string | null
  colecao: string
  favorito: boolean
  ordem: number
  tags: string[]
}

export const ETAPAS_VIDEO: { id: Etapa; nome: string; cor: string }[] = [
  { id: 'briefing', nome: 'Briefing', cor: '#7E9CC4' },
  { id: 'cortando', nome: 'Editando', cor: '#E08A2B' },
  { id: 'revisao', nome: 'Editado', cor: '#8B5CF6' },
  { id: 'entregue', nome: 'Enviado', cor: '#1F8A5B' },
]

export const ETAPAS_CONTEUDO = [
  { id: 'ideia', nome: 'Ideia', cor: '#7E9CC4' },
  { id: 'roteiro', nome: 'Roteiro', cor: '#8B5CF6' },
  { id: 'gravado', nome: 'Gravado', cor: '#E0702B' },
  { id: 'editado', nome: 'Editado', cor: '#0EA5E9' },
  { id: 'agendado', nome: 'Agendado', cor: '#D9A514' },
  { id: 'postado', nome: 'Postado', cor: '#1F8A5B' },
]

export const FORMATOS = [
  { valor: 'reels', nome: 'Reels' },
  { valor: 'vsl', nome: 'VSL' },
  { valor: 'criativo', nome: 'Criativo' },
  { valor: 'aula', nome: 'Aula' },
  { valor: 'institucional', nome: 'Institucional' },
  { valor: 'outro', nome: 'Outro' },
]
export const nomeFormato = (v: string) => FORMATOS.find(f => f.valor === v)?.nome ?? v

export const AGUARDANDO = [
  { valor: 'eu', nome: 'Eu' },
  { valor: 'cliente', nome: 'Cliente' },
  { valor: 'gravacao', nome: 'Gravação' },
  { valor: 'aprovacao', nome: 'Aprovação' },
]

export const CANAIS = [
  { valor: 'youtube', nome: 'YouTube' },
  { valor: 'tiktok', nome: 'TikTok' },
  { valor: 'instagram', nome: 'Instagram' },
  { valor: 'kwai', nome: 'Kwai' },
]
export const nomeCanal = (v: string) => CANAIS.find(c => c.valor === v)?.nome ?? v

/** Dias sem trocar de etapa. Enviado nao conta: parou porque acabou. */
export function diasParado(v: Video, agora = Date.now()): number {
  return v.estagio === 'entregue' ? 0 : Math.max(0, Math.floor((agora - new Date(v.movido_em).getTime()) / 86_400_000))
}

/** Endereco completo e seguro de abrir, ou null. */
export function urlSegura(texto: string | null): string | null {
  const t = texto?.trim()
  if (!t) return null
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) && !/^[^/]+:\d+/.test(t) ? t : `https://${t}`)
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : null
  } catch {
    return null
  }
}

export function dominio(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

/** Texto que vai para o cliente no WhatsApp. */
export function resumoEntregas(lista: Entrega[], mes: string, cliente: string, total: number): string {
  const feitas = lista.filter(e => e.concluido).length
  return [
    `🎬 *Relatório de Vídeos - ${mes}*`,
    `📌 *Cliente:* ${cliente}`,
    `📊 *Progresso:* ${feitas}/${total} concluídos`,
    '',
    ...lista.map(e => `${e.concluido ? '✅' : '⏳'} ${e.titulo}`),
  ].join('\n')
}
