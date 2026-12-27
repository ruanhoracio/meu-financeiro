// Mapa das tabelas que a API expoe, com o tipo logico de cada coluna.
// E a lista de permissao da API: tabela ou coluna fora daqui e recusada,
// e os nomes usados no SQL saem sempre deste arquivo, nunca do pedido.

export type Tipo = 'text' | 'int' | 'dec' | 'bool' | 'json' | 'ts' | 'date'

export interface Tabela {
  colunas: Record<string, Tipo>
  /** id gerado pelo servidor quando o pedido nao traz um */
  idAuto: boolean
  /** colunas preenchidas com o instante atual quando ausentes na insercao */
  agora: string[]
  /** tabela de um perfil so: para o outro, e como se nao existisse */
  so?: 'eu' | 'esposa'
}

export const TABELAS: Record<string, Tabela> = {
  perfis: {
    colunas: { id: 'text', dono: 'text', nome: 'text', avatar_url: 'text', updated_at: 'ts' },
    idAuto: false,
    agora: ['updated_at'],
  },
  categorias: {
    colunas: {
      id: 'text', nome: 'text', icone: 'text', cor: 'text', keywords: 'json',
      created_by: 'text', created_at: 'ts',
    },
    idAuto: true,
    agora: ['created_at'],
  },
  lancamentos: {
    colunas: {
      id: 'text', user_id: 'text', dono: 'text', mes: 'int', ano: 'int', categoria_id: 'text',
      descricao: 'text', valor: 'dec', tipo: 'text', status: 'text', data_vencimento: 'date',
      created_at: 'ts', parcela_atual: 'int', parcelas_total: 'int', origem: 'text',
    },
    idAuto: true,
    agora: ['created_at'],
  },
  rendas: {
    colunas: { id: 'text', user_id: 'text', dono: 'text', mes: 'int', ano: 'int', valor: 'dec' },
    idAuto: true,
    agora: [],
  },
  cofrinhos: {
    colunas: {
      id: 'text', nome: 'text', icone: 'text', cor: 'text', valor_alvo: 'dec', valor_atual: 'dec',
      descricao: 'text', concluido: 'bool', created_at: 'ts', data_fim: 'date',
    },
    idAuto: true,
    agora: ['created_at'],
  },
  aportes_cofrinhos: {
    colunas: {
      id: 'text', cofrinho_id: 'text', user_id: 'text', dono: 'text', valor: 'dec', data: 'date',
      observacao: 'text', created_at: 'ts',
    },
    idAuto: true,
    agora: ['created_at'],
  },
  freelas: {
    colunas: {
      id: 'text', user_id: 'text', dono: 'text', mes: 'int', ano: 'int', nome_servico: 'text',
      valor: 'dec', recebido: 'bool', created_at: 'ts', data_pagamento: 'date',
    },
    idAuto: true,
    agora: ['created_at'],
  },

  // ---- vida e trabalho do Ruan (migrations/0005) ----
  projetos: {
    colunas: { id: 'text', nome: 'text', tipo: 'text', cor: 'text', ativo: 'bool', meta_videos_mensal: 'int' },
    idAuto: true,
    agora: [],
    so: 'eu',
  },
  tarefas: {
    colunas: {
      id: 'text', titulo: 'text', descricao: 'text', projeto_id: 'text', prazo: 'date', prioridade: 'text',
      status: 'text', recorrencia: 'text', parent_id: 'text', etiquetas: 'json', ordem: 'int',
      concluida_em: 'ts', criado_em: 'ts',
    },
    idAuto: true,
    agora: ['criado_em'],
    so: 'eu',
  },
  eventos: {
    colunas: {
      id: 'text', titulo: 'text', inicio: 'date', fim: 'date', local: 'text', recorrencia: 'text',
      projeto_id: 'text', origem: 'text', criado_em: 'ts',
    },
    idAuto: true,
    agora: ['criado_em'],
    so: 'eu',
  },
  notas: {
    colunas: {
      id: 'text', titulo: 'text', conteudo: 'text', tags: 'json', projeto_id: 'text',
      criado_em: 'ts', atualizado_em: 'ts',
    },
    idAuto: true,
    agora: ['criado_em', 'atualizado_em'],
    so: 'eu',
  },

  // ---- trabalho do Ruan (migrations/0006) ----
  // video e entrega sao gravados por worker/trabalho.ts, que mantem os dois juntos
  videos: {
    colunas: {
      id: 'text', titulo: 'text', projeto_id: 'text', formato: 'text', estagio: 'text', prazo: 'date',
      estimativa_horas: 'dec', horas_reais: 'dec', aguardando: 'text', link_bruto: 'text', link_entrega: 'text',
      instrucoes: 'text', rodadas_alteracao: 'int', movido_em: 'ts', entregue_em: 'ts', criado_em: 'ts',
    },
    idAuto: true,
    agora: ['movido_em', 'criado_em'],
    so: 'eu',
  },
  entregas_mensais: {
    colunas: {
      id: 'text', titulo: 'text', formato: 'text', concluido: 'bool', mes: 'int', ano: 'int',
      projeto_id: 'text', video_id: 'text', criado_em: 'ts',
    },
    idAuto: true,
    agora: ['criado_em'],
    so: 'eu',
  },
  conteudos: {
    colunas: {
      id: 'text', titulo: 'text', roteiro: 'text', status: 'text', canais: 'json', data: 'date', link: 'text',
      ordem: 'int', zernio_post_id: 'text', zernio_status: 'text', sincronizado_em: 'ts',
      criado_em: 'ts', atualizado_em: 'ts',
    },
    idAuto: true,
    agora: ['criado_em', 'atualizado_em'],
    so: 'eu',
  },
  links: {
    colunas: {
      id: 'text', url: 'text', titulo: 'text', descricao: 'text', colecao: 'text', favorito: 'bool',
      ordem: 'int', tags: 'json', criado_em: 'ts',
    },
    idAuto: true,
    agora: ['criado_em'],
    so: 'eu',
  },
}

/** Instante atual no mesmo formato que o Supabase devolvia. */
export function agoraIso(): string {
  return new Date().toISOString().replace('Z', '+00:00')
}

export class ErroApi extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Converte um valor vindo do app para o que o SQLite guarda. */
export function codificar(tabela: string, coluna: string, valor: unknown): unknown {
  const tipo = TABELAS[tabela].colunas[coluna]
  if (valor === null || valor === undefined) return null
  switch (tipo) {
    case 'bool':
      return valor === true || valor === 'true' || valor === 1 ? 1 : 0
    case 'int': {
      const n = Number(valor)
      if (!Number.isFinite(n)) throw new ErroApi(400, '22P02', `valor invalido para ${coluna}`)
      return n
    }
    case 'dec': {
      const n = Number(valor)
      if (!Number.isFinite(n)) throw new ErroApi(400, '22P02', `valor invalido para ${coluna}`)
      return Math.round(n * 100) / 100 // DECIMAL(10,2)
    }
    case 'json':
      return JSON.stringify(valor)
    default:
      return String(valor)
  }
}

/** Converte uma linha do SQLite para o formato que o app recebia. */
export function decodificar(tabela: string, linha: Record<string, unknown>): Record<string, unknown> {
  const colunas = TABELAS[tabela].colunas
  const saida: Record<string, unknown> = {}
  for (const [coluna, valor] of Object.entries(linha)) {
    const tipo = colunas[coluna]
    if (valor === null || valor === undefined) saida[coluna] = null
    else if (tipo === 'bool') saida[coluna] = valor === 1 || valor === true
    else if (tipo === 'json') saida[coluna] = typeof valor === 'string' ? JSON.parse(valor) : valor
    else saida[coluna] = valor
  }
  return saida
}
