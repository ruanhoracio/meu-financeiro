'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react'

// O "olho": esconde todo valor em dinheiro do app. A escolha fica guardada no
// aparelho, entao quem fechou o app com tudo tapado abre com tudo tapado.
const CHAVE = 'mylife-valores-ocultos'

type HideValuesContextType = {
  hidden: boolean
  toggleHidden: () => void
  mask: (value: string) => string
}

const HideValuesContext = createContext<HideValuesContextType>({
  hidden: false,
  toggleHidden: () => {},
  mask: (v) => v,
})

export function HideValuesProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    try { setHidden(localStorage.getItem(CHAVE) === '1') } catch { /* sem armazenamento: comeca visivel */ }
  }, [])

  const toggleHidden = useCallback(() => {
    const novo = !hidden
    try { localStorage.setItem(CHAVE, novo ? '1' : '0') } catch { /* vale so nesta visita */ }
    setHidden(novo)
  }, [hidden])

  const valor = useMemo(() => ({
    hidden,
    toggleHidden,
    mask: (v: string) => (hidden ? 'R$ ••••' : v),
  }), [hidden, toggleHidden])

  return <HideValuesContext.Provider value={valor}>{children}</HideValuesContext.Provider>
}

export const useHideValues = () => useContext(HideValuesContext)
