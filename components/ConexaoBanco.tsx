'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { WifiOff, RefreshCw, CheckCircle2 } from 'lucide-react'

// Quando o banco nao responde, as telas leem "nenhum dado" e mostram
// R$ 0,00 em tudo, o que parece perda de dados. Este hook detecta a falha
// de conexao (erro de rede ou resposta 5xx) para o layout avisar e travar
// a tela em vez de exibir zeros como se fossem reais.

export type EstadoConexao = 'ok' | 'fora' | 'voltou'

export function useConexaoBanco() {
  const pathname = usePathname()
  const [estado, setEstado] = useState<EstadoConexao>('ok')
  const [checando, setChecando] = useState(false)
  const jaCaiu = useRef(false)

  const checar = useCallback(async () => {
    setChecando(true)
    let fora = false
    try {
      const { error, status } = await supabase.from('categorias').select('id').limit(1)
      // erro de regra/consulta (4xx) nao e queda: so rede ou 5xx contam
      fora = !!error && (!status || status >= 500)
    } catch {
      fora = true
    }
    setChecando(false)
    if (fora) {
      jaCaiu.current = true
      setEstado('fora')
    } else {
      setEstado(jaCaiu.current ? 'voltou' : 'ok')
    }
  }, [])

  useEffect(() => { checar() }, [pathname, checar])

  // enquanto estiver fora, tenta de novo sozinho
  useEffect(() => {
    if (estado !== 'fora') return
    const t = setInterval(checar, 15000)
    return () => clearInterval(t)
  }, [estado, checar])

  return { estado, checando, checar }
}

export function ConexaoBanner({ estado, checando, checar }: ReturnType<typeof useConexaoBanco>) {
  if (estado === 'ok') return null

  if (estado === 'voltou') {
    return (
      <div className="conexao-banner conexao-voltou" role="status">
        <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
        <div className="conexao-text"><strong>Conexão restabelecida.</strong> Recarregue para ver seus valores.</div>
        <button className="btn btn-secondary btn-sm" onClick={() => window.location.reload()}>
          <RefreshCw size={14} /> Recarregar
        </button>
      </div>
    )
  }

  return (
    <div className="conexao-banner conexao-fora" role="alert">
      <WifiOff size={18} style={{ flexShrink: 0 }} />
      <div className="conexao-text">
        <strong>Sem conexão com o banco de dados.</strong>{' '}
        Seus dados não foram apagados — os valores zerados são só a falha de conexão.
        Nada do que você lançar agora será salvo. Tentando reconectar…
      </div>
      <button className="btn btn-secondary btn-sm" onClick={checar} disabled={checando}>
        <RefreshCw size={14} className={checando ? 'animate-spin' : undefined} /> Tentar agora
      </button>
    </div>
  )
}
