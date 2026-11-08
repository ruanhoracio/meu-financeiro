'use client'
import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { CreditCard, Upload, Check, X } from 'lucide-react'

// Lembrete semanal de subir o extrato do cartao.
//
// Aparece quando a ultima importacao de cartao (created_at dos lancamentos
// com origem='cartao') tem 7 dias ou mais. Some quando um extrato novo e
// importado ou quando o usuario clica "Ja subi" — nos dois casos volta a
// aparecer depois de 7 dias.
//
// A data da ultima importacao vem do banco, entao vale para qualquer
// aparelho. O "Ja subi" fica no localStorage, so neste aparelho.

const DIAS = 7
const SNOOZE_KEY = 'mf_extrato_ok_ate'
export const EXTRATO_EVENT = 'mf:extrato-importado'

/** Silencia o lembrete por 7 dias neste aparelho. */
export function silenciarLembreteExtrato() {
  try {
    const ate = new Date(); ate.setDate(ate.getDate() + DIAS)
    localStorage.setItem(SNOOZE_KEY, ate.toISOString())
  } catch {}
  window.dispatchEvent(new Event(EXTRATO_EVENT))
}

export default function ExtratoReminder() {
  const { user } = useAuth()
  const pathname = usePathname()
  const [ultima, setUltima] = useState<Date | null | undefined>(undefined)
  const [silenciadoAte, setSilenciadoAte] = useState<Date | null>(null)

  const carregar = useCallback(async () => {
    try {
      const raw = localStorage.getItem(SNOOZE_KEY)
      setSilenciadoAte(raw ? new Date(raw) : null)
    } catch { setSilenciadoAte(null) }

    const { data } = await supabase
      .from('lancamentos')
      .select('created_at')
      .eq('origem', 'cartao')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    setUltima(data?.created_at ? new Date(data.created_at) : null)
  }, [])

  useEffect(() => {
    if (!user) return
    carregar()
    window.addEventListener(EXTRATO_EVENT, carregar)
    return () => window.removeEventListener(EXTRATO_EVENT, carregar)
  }, [user, pathname, carregar])

  if (!user || ultima === undefined) return null
  if (pathname === '/importar') return null

  const agora = new Date()
  if (silenciadoAte && agora < silenciadoAte) return null

  const diasDesde = ultima ? Math.floor((agora.getTime() - ultima.getTime()) / 86400000) : null
  if (diasDesde !== null && diasDesde < DIAS) return null

  return (
    <div className="reminder-banner" role="status">
      <div className="reminder-icon"><CreditCard size={18} /></div>
      <div className="reminder-text">
        <strong>Hora de subir o extrato do cartão.</strong>{' '}
        {diasDesde === null
          ? 'Nenhum extrato importado ainda.'
          : `Último importado há ${diasDesde} dias (${ultima!.toLocaleDateString('pt-BR')}).`}
      </div>
      <div className="reminder-actions">
        <Link href="/importar" className="btn btn-primary btn-sm">
          <Upload size={14} /> Importar extrato
        </Link>
        <button className="btn btn-ghost btn-sm" onClick={silenciarLembreteExtrato} title="Esconde por 7 dias">
          <Check size={14} /> Já subi
        </button>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={silenciarLembreteExtrato} aria-label="Fechar por 7 dias">
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
