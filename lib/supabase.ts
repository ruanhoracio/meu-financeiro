// Cliente de dados do app.
//
// O banco saiu do Supabase e foi para o D1 da Cloudflare, atras da API em
// worker/. Este arquivo mantem o nome `supabase` e a mesma forma de uso
// (from().select().eq()..., insert, update, delete, upsert, rpc, storage)
// para as telas continuarem iguais: cada consulta vira um pedido a
// /api/db, e a resposta volta no formato { data, error, status }.
//
// So implementa o que o app usa. Sem imports e so com sintaxe apagavel de
// TypeScript, para scripts/ poderem carregar este arquivo direto no Node.

type Resultado = { data: any; error: any; status: number; count: null }
type Linha = Record<string, unknown>

export type OpcoesCliente = {
  /** origem da API; vazio = mesma origem do app */
  base: string
  token: () => string | null
  /** chamado quando a API recusa a sessao (401) */
  aoExpirar?: () => void
}

const CHAVE_TOKEN = 'meu_financeiro_token'
const CHAVE_USUARIO = 'meu_financeiro_user'
const CHAVE_FRACA = 'meu_financeiro_senha_fraca'

/** Mesma regra do servidor (worker/auth.ts). */
export const SENHA_MIN = 8
export const senhaForte = (s: string) => s.length >= SENHA_MIN && /[a-zA-Z]/.test(s) && /\d/.test(s)

export type UserProfile = {
  id: string
  email: string
  dono: 'eu' | 'esposa'
  nome: string
}

async function chamar(opcoes: OpcoesCliente, rota: string, init: RequestInit): Promise<Resultado> {
  const token = opcoes.token()
  let res: Response
  try {
    res = await fetch(opcoes.base + rota, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    })
  } catch (e) {
    // sem rede: status 0, como o cliente do Supabase fazia
    return { data: null, error: { message: e instanceof Error ? e.message : 'Failed to fetch' }, status: 0, count: null }
  }

  let corpo: any = null
  try { corpo = await res.json() } catch {}

  if (res.status === 401 && corpo?.error?.code === 'SESSAO') opcoes.aoExpirar?.()

  if (!res.ok) {
    return {
      data: null,
      error: corpo?.error ?? { message: `HTTP ${res.status}`, code: String(res.status) },
      status: res.status,
      count: null,
    }
  }
  return { data: corpo?.data ?? null, error: null, status: res.status, count: null }
}

class Consulta implements PromiseLike<Resultado> {
  private opcoes: OpcoesCliente
  private pedido: {
    tabela: string
    acao: 'select' | 'insert' | 'update' | 'delete' | 'upsert'
    colunas?: string
    filtros: { col: string; op: 'eq' | 'neq'; val: unknown }[]
    ou: string[]
    ordem: { col: string; asc: boolean }[]
    limite?: number
    valores?: Linha | Linha[]
    conflito?: string
    retornar?: boolean
  }
  private unico: 'single' | 'maybeSingle' | null = null

  constructor(opcoes: OpcoesCliente, tabela: string) {
    this.opcoes = opcoes
    this.pedido = { tabela, acao: 'select', filtros: [], ou: [], ordem: [] }
  }

  /** Depois de insert/update/delete/upsert, pede as linhas de volta. */
  select(colunas = '*'): this {
    if (this.pedido.acao !== 'select') this.pedido.retornar = true
    this.pedido.colunas = colunas
    return this
  }

  insert(valores: Linha | Linha[]): this {
    this.pedido.acao = 'insert'
    this.pedido.valores = valores
    return this
  }

  update(valores: Linha): this {
    this.pedido.acao = 'update'
    this.pedido.valores = valores
    return this
  }

  delete(): this {
    this.pedido.acao = 'delete'
    return this
  }

  upsert(valores: Linha | Linha[], opcoes?: { onConflict?: string }): this {
    this.pedido.acao = 'upsert'
    this.pedido.valores = valores
    this.pedido.conflito = opcoes?.onConflict
    return this
  }

  eq(col: string, val: unknown): this {
    this.pedido.filtros.push({ col, op: 'eq', val })
    return this
  }

  neq(col: string, val: unknown): this {
    this.pedido.filtros.push({ col, op: 'neq', val })
    return this
  }

  /** Grupo OR no formato do PostgREST: "dono.eq.eu,dono.eq.conjunto". */
  or(filtros: string): this {
    this.pedido.ou.push(filtros)
    return this
  }

  order(col: string, opcoes?: { ascending?: boolean }): this {
    this.pedido.ordem.push({ col, asc: opcoes?.ascending ?? true })
    return this
  }

  limit(n: number): this {
    this.pedido.limite = n
    return this
  }

  /** Exatamente uma linha; erro se vier zero ou mais de uma. */
  single(): this {
    this.unico = 'single'
    return this
  }

  /** Uma linha ou null; erro se vier mais de uma. */
  maybeSingle(): this {
    this.unico = 'maybeSingle'
    return this
  }

  private async executar(): Promise<Resultado> {
    const r = await chamar(this.opcoes, '/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.pedido),
    })
    if (r.error || !this.unico) return r

    const linhas: unknown[] = Array.isArray(r.data) ? r.data : []
    if (linhas.length === 1) return { ...r, data: linhas[0] }
    if (linhas.length === 0 && this.unico === 'maybeSingle') return { ...r, data: null }
    return {
      data: null,
      error: {
        code: 'PGRST116',
        message: 'JSON object requested, multiple (or no) rows returned',
        details: `The result contains ${linhas.length} rows`,
      },
      status: 406,
      count: null,
    }
  }

  then<A = Resultado, B = never>(
    ok?: ((valor: Resultado) => A | PromiseLike<A>) | null,
    falha?: ((motivo: unknown) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    return this.executar().then(ok, falha)
  }
}

export function criarCliente(opcoes: OpcoesCliente) {
  return {
    from: (tabela: string) => new Consulta(opcoes, tabela),

    /** Chamada autenticada a uma rota propria da API (ex.: /api/banco). */
    api: (rota: string, init: RequestInit = {}): Promise<Resultado> => chamar(opcoes, rota, init),

    rpc: (nome: string, argumentos: Linha): Promise<Resultado> =>
      chamar(opcoes, `/api/rpc/${nome}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(argumentos),
      }),

    // So existe um "bucket": a foto de perfil de quem esta logado. O nome
    // do arquivo comeca com o dono ("eu-1700000000000.jpg").
    storage: {
      from: (_bucket: string) => ({
        upload: (_nome: string, arquivo: Blob, o?: { contentType?: string; upsert?: boolean }): Promise<Resultado> =>
          chamar(opcoes, '/api/avatar', {
            method: 'POST',
            headers: { 'Content-Type': o?.contentType || arquivo.type || 'image/jpeg' },
            body: arquivo,
          }),
        getPublicUrl: (nome: string) => {
          const [dono, resto = ''] = nome.split('-')
          const versao = resto.split('.')[0] || String(Date.now())
          return { data: { publicUrl: `${opcoes.base}/api/avatar/${dono}?v=${versao}` } }
        },
      }),
    },

    // ---- login ----
    auth: {
      /** Quais perfis ja tem senha. null se a API nao respondeu. */
      estado: async (): Promise<{ eu: boolean; esposa: boolean } | null> => {
        try {
          const res = await fetch(`${opcoes.base}/api/auth/estado`)
          return res.ok ? await res.json() : null
        } catch {
          return null
        }
      },

      entrar: async (dono: 'eu' | 'esposa', senha: string): Promise<
        { usuario: UserProfile; token: string; criou: boolean; senhaFraca: boolean; erro: null } | { usuario: null; erro: string }
      > => {
        try {
          const res = await fetch(`${opcoes.base}/api/auth/entrar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dono, senha }),
          })
          const corpo: any = await res.json().catch(() => null)
          if (!res.ok) return { usuario: null, erro: corpo?.error?.message || 'Não foi possível entrar. Tente de novo.' }
          return { usuario: corpo.usuario, token: corpo.token, criou: corpo.criou, senhaFraca: !!corpo.senhaFraca, erro: null }
        } catch {
          return { usuario: null, erro: 'Sem conexão com o servidor. Tente de novo.' }
        }
      },

      /** Em caso de sucesso devolve o token novo, que substitui o atual. */
      trocarSenha: async (nova: string): Promise<{ error: string | null; token: string | null }> => {
        const token = opcoes.token()
        try {
          const res = await fetch(`${opcoes.base}/api/auth/senha`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify({ nova }),
          })
          const corpo: any = await res.json().catch(() => null)
          if (!res.ok) return { error: corpo?.error?.message || 'Erro ao salvar senha', token: null }
          return { error: null, token: corpo?.token ?? null }
        } catch {
          return { error: 'Sem conexão com o servidor. Tente de novo.', token: null }
        }
      },
    },
  }
}

// ---- sessao no navegador ----

export const sessao = {
  token: (): string | null => {
    try { return typeof localStorage === 'undefined' ? null : localStorage.getItem(CHAVE_TOKEN) } catch { return null }
  },
  usuario: (): UserProfile | null => {
    try {
      const bruto = typeof localStorage === 'undefined' ? null : localStorage.getItem(CHAVE_USUARIO)
      return bruto ? (JSON.parse(bruto) as UserProfile) : null
    } catch { return null }
  },
  salvar: (usuario: UserProfile, token?: string) => {
    localStorage.setItem(CHAVE_USUARIO, JSON.stringify(usuario))
    if (token) localStorage.setItem(CHAVE_TOKEN, token)
  },
  /** A senha atual nao atende a regra: o app exige a troca. */
  senhaFraca: (): boolean => {
    try { return typeof localStorage !== 'undefined' && localStorage.getItem(CHAVE_FRACA) === '1' } catch { return false }
  },
  marcarSenhaFraca: (fraca: boolean) => {
    try { fraca ? localStorage.setItem(CHAVE_FRACA, '1') : localStorage.removeItem(CHAVE_FRACA) } catch {}
  },
  limpar: () => {
    try {
      localStorage.removeItem(CHAVE_USUARIO)
      localStorage.removeItem(CHAVE_TOKEN)
      localStorage.removeItem(CHAVE_FRACA)
    } catch {}
  },
}

export const supabase = criarCliente({
  base: (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_BASE) || '',
  token: sessao.token,
  aoExpirar: () => {
    sessao.limpar()
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') window.location.replace('/login')
  },
})
