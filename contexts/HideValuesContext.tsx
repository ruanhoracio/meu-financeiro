'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react'

// O "olho": esconde dinheiro (mask), nomes e descricoes (maskTexto) e
// percentuais (maskPct), para poder mostrar o app a outras pessoas. O texto e
// trocado de verdade, nao borrado: nada volta de um print. A escolha fica no
// aparelho, entao quem fechou o app com tudo tapado abre com tudo tapado.
const CHAVE = 'mylife-valores-ocultos'

type HideValuesContextType = {
  hidden: boolean
  toggleHidden: () => void
  mask: (value: string) => string
  maskTexto: (value: string) => string
  maskPct: (value: string) => string
}

const HideValuesContext = createContext<HideValuesContextType>({
  hidden: false,
  toggleHidden: () => {},
  mask: (v) => v,
  maskTexto: (v) => v,
  maskPct: (v) => v,
})

export function HideValuesProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    try { setHidden(localStorage.getItem(CHAVE) === '1') } catch { /* sem armazenamento: comeca visivel */ }
  }, [])

  // para o que so o CSS alcanca: campos de formulario e barras de progresso
  useEffect(() => {
    document.documentElement.toggleAttribute('data-oculto', hidden)
  }, [hidden])

  const toggleHidden = useCallback(() => {
    const novo = !hidden
    try { localStorage.setItem(CHAVE, novo ? '1' : '0') } catch { /* vale so nesta visita */ }
    setHidden(novo)
  }, [hidden])

  const valor = useMemo(() => ({
    hidden,
    toggleHidden,
    mask: (v: string) => (hidden ? 'R$ ••••' : v),
    maskTexto: (v: string) => (hidden ? '••••••••' : v),
    maskPct: (v: string) => (hidden ? '••%' : v),
  }), [hidden, toggleHidden])

  return <HideValuesContext.Provider value={valor}>{children}</HideValuesContext.Provider>
}

export const useHideValues = () => useContext(HideValuesContext)
