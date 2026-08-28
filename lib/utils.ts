export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value)
}

export function formatMonth(mes: number, ano: number): string {
  const meses = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ]
  return `${meses[mes - 1]}/${ano}`
}

export function getCurrentMonth(): { mes: number; ano: number } {
  const now = new Date()
  return { mes: now.getMonth() + 1, ano: now.getFullYear() }
}

export function getStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    pago: 'Pago',
    aguardando: 'Aguardando',
    proximo_mes: 'Próximo mês',
  }
  return labels[status] || status
}

export function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    pago: 'var(--color-status-pago)',
    aguardando: 'var(--color-status-aguardando)',
    proximo_mes: 'var(--color-status-proximo)',
  }
  return colors[status] || 'var(--color-text-muted)'
}

export function getStatusBg(status: string): string {
  const colors: Record<string, string> = {
    pago: 'var(--color-status-pago-bg)',
    aguardando: 'var(--color-status-aguardando-bg)',
    proximo_mes: 'var(--color-status-proximo-bg)',
  }
  return colors[status] || 'transparent'
}

export function getDonoLabel(dono: string): string {
  const labels: Record<string, string> = {
    eu: 'Eu',
    esposa: 'Esposa',
    conjunto: 'Conjunto',
  }
  return labels[dono] || dono
}

export function getLast6Months(): Array<{ mes: number; ano: number; label: string }> {
  const result = []
  const now = new Date()
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    result.push({
      mes: d.getMonth() + 1,
      ano: d.getFullYear(),
      label: formatMonth(d.getMonth() + 1, d.getFullYear()).split('/')[0].substring(0, 3),
    })
  }
  return result
}

export function calcPercentChange(current: number, previous: number): number {
  if (previous === 0) return 0
  return ((current - previous) / previous) * 100
}

export function getTipoLabel(tipo: string, parcelaAtual?: number | null, parcelasTotal?: number | null): string {
  if (tipo === 'fixa') return '🔄 Fixa'
  if (tipo === 'parcela_unica') return '🔹 Única'
  if (tipo === 'parcelado' && parcelasTotal) {
    return `${parcelaAtual || 1}/${parcelasTotal}`
  }
  return ''
}

export function getTipoShortLabel(tipo: string, parcelaAtual?: number | null, parcelasTotal?: number | null): string {
  if (tipo === 'fixa') return 'Fixa'
  if (tipo === 'parcela_unica') return 'Única'
  if (tipo === 'parcelado' && parcelasTotal) {
    return `${parcelaAtual || 1}/${parcelasTotal}`
  }
  return ''
}

/**
 * Cor do cofrinho/categoria ajustada para ficar legivel como texto.
 * A cor escolhida pelo usuario pode ser escura demais no tema escuro
 * (ou clara demais no claro), entao clareamos/escurecemos ate passar
 * de um contraste minimo contra o fundo.
 */
export function corLegivel(hex: string | null | undefined, theme: string): string {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return 'var(--color-primary)'

  let r = parseInt(hex.slice(1, 3), 16)
  let g = parseInt(hex.slice(3, 5), 16)
  let b = parseInt(hex.slice(5, 7), 16)

  // luminancia relativa percebida (0 = preto, 255 = branco)
  const lum = () => 0.299 * r + 0.587 * g + 0.114 * b

  if (theme === 'dark') {
    // clareia em direcao ao branco ate ficar visivel sobre o fundo escuro
    while (lum() < 150) {
      r = Math.round(r + (255 - r) * 0.25)
      g = Math.round(g + (255 - g) * 0.25)
      b = Math.round(b + (255 - b) * 0.25)
    }
  } else {
    // escurece em direcao ao preto ate ficar visivel sobre o fundo claro
    while (lum() > 150) {
      r = Math.round(r * 0.8)
      g = Math.round(g * 0.8)
      b = Math.round(b * 0.8)
    }
  }

  return `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`
}

/**
 * Converte uma coluna DATE ('YYYY-MM-DD') em Date no fuso local.
 * new Date('2026-11-05') e interpretado como meia-noite UTC, o que em
 * UTC-3 exibe 04/11 — um dia antes do prazo real.
 */
export function parseDataLocal(iso: string): Date {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number)
  return new Date(ano, mes - 1, dia)
}
