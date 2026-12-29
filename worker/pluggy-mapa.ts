// Traduz os objetos da Pluggy para as linhas das tabelas pluggy_*.
// Sem imports e so com sintaxe apagavel de TypeScript: e usado pelo Worker
// e tambem direto no Node por scripts/nubank-historico.mjs, para as duas
// cargas gravarem exatamente o mesmo formato.

type Json = Record<string, any>

export const ultimos4 = (s: unknown): string | null => (s ? String(s).slice(-4) : null)

export const COLUNAS_CONTA = [
  'id', 'dono', 'tipo', 'nome', 'final', 'saldo', 'limite', 'disponivel', 'minimo', 'fechamento', 'vencimento',
  'bandeira', 'nivel', 'atualizado_em',
]

/** `dono` e o perfil do app (eu / esposa) a que a conexao pertence. */
export function linhaConta(c: Json, dono: string): unknown[] {
  const credito = c.creditData ?? {}
  return [
    c.id, dono, c.type, c.marketingName ?? c.name ?? null, ultimos4(c.number), c.balance ?? 0,
    credito.creditLimit ?? null, credito.availableCreditLimit ?? null, credito.minimumPayment ?? null,
    credito.balanceCloseDate ?? null, credito.balanceDueDate ?? null, credito.brand ?? null, credito.level ?? null,
    c.updatedAt ?? null,
  ]
}

export const COLUNAS_TRANSACAO = [
  'id', 'conta_id', 'data', 'descricao', 'valor', 'tipo', 'status', 'categoria', 'operacao', 'contraparte',
  'cartao_final', 'parcela', 'parcelas', 'data_compra', 'fatura', 'alterado_em',
]

export function linhaTransacao(t: Json): unknown[] {
  const m = t.creditCardMetadata ?? {}
  const pagamento = t.paymentData ?? {}
  // so o nome de quem enviou ou recebeu; documento e conta de terceiros nao sao guardados
  const contraparte = (t.amount > 0 ? pagamento.payer?.name : pagamento.receiver?.name) ?? null
  const fatura = m.billForecastDate ?? m.billPostDate ?? null
  const parcelado = m.totalInstallments > 1
  return [
    t.id, t.accountId, t.date, t.description ?? null, Math.round(t.amount * 100) / 100, t.type ?? null,
    t.status ?? null, t.category ?? null, t.operationType ?? null, contraparte, ultimos4(m.cardNumber),
    parcelado ? m.installmentNumber ?? null : null, parcelado ? m.totalInstallments : null,
    m.purchaseDate ?? null, fatura ? String(fatura).slice(0, 7) : null, t.updatedAt ?? null,
  ]
}

export const COLUNAS_FATURA = ['id', 'conta_id', 'vencimento', 'fechamento', 'total', 'minimo']

export function linhaFatura(f: Json, contaId: string): unknown[] {
  return [f.id, contaId, f.dueDate, f.billClosingDate ?? null, f.totalAmount ?? 0, f.minimumPaymentAmount ?? null]
}

export const COLUNAS_INVESTIMENTO = [
  'id', 'dono', 'tipo', 'saldo', 'bruto', 'aplicado', 'resgatavel', 'taxa', 'indexador', 'data', 'vencimento',
]

const centavos = (n: unknown): number | null => (typeof n === 'number' ? Math.round(n * 100) / 100 : null)

export function linhaInvestimento(i: Json, dono: string): unknown[] {
  return [
    i.id, dono, i.subtype ?? i.type ?? null, centavos(i.balance) ?? 0, centavos(i.amount), i.amountOriginal ?? null,
    centavos(i.amountWithdrawal), i.rate ?? null, i.rateType ?? null, i.purchaseDate ?? i.issueDate ?? null, i.dueDate ?? null,
  ]
}

/** Grava varias linhas num comando so; o parametro e a lista em JSON. */
export const sqlGravar = (tabela: string, colunas: string[]): string =>
  `INSERT OR REPLACE INTO ${tabela} (${colunas.join(', ')})
   SELECT ${colunas.map((_, i) => `json_extract(value, '$[${i}]')`).join(', ')} FROM json_each(?)`
